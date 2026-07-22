import { getDB } from './db';

// ── Constants ──────────────────────────────────────────────────────────────────

// URL default Google Apps Script — dapat diubah via Pengaturan > Backup & Restore
export const DEFAULT_CLOUD_API =
  'https://script.google.com/macros/s/AKfycbzEAfl2bCwBNOsmjpXB-El5-FtbRfiv2qJTPM_n4h0K7hB382YNMAQN0HVSUHoCSeUWbg/exec';

// Alias untuk backward compat (komponen lain mengimpor CLOUD_API)
export const CLOUD_API = DEFAULT_CLOUD_API;

const API_KEY = 'IPAW-EMC';

// Semua permintaan ke GAS diproksikan lewat API server untuk menghindari
// blokir CORS di lingkungan Replit / browser tertentu.
// Di mode offline (file://) permintaan dikirim langsung ke GAS — CORS dinonaktifkan
// oleh file buka-ipaw-offline.bat yang membuka Chrome dengan --disable-web-security.
const PROXY_BASE = '/api';

/** Deteksi mode offline: app dibuka sebagai file lokal (file:// protocol) */
function isOfflineMode(): boolean {
  return typeof window !== 'undefined' && window.location.protocol === 'file:';
}

// Object stores yang diikutkan dalam backup cloud
// (masterTarifs & masterTarifItems dikecualikan karena ukurannya besar)
const BACKUP_STORES = [
  'users',
  'patients',
  'episodes',
  'pendings',
  'justInfos',
  'operanShifts',
  'importLogs',
  'activityLogs',
  'settings',
  'estimasiBiaya',
  'syncLogs',
  'billingRules',
  'billingChecks',
] as const;

// ── Baca URL GAS dari settings (dengan fallback ke DEFAULT) ───────────────────

export const getCloudApiUrl = async (): Promise<string> => {
  try {
    const db = await getDB();
    const entry = await db.get('settings', 'cloudApiUrl');
    const url: string = entry?.value?.trim();
    if (url && url.startsWith('https://script.google.com/')) {
      return url;
    }
  } catch {
    // fallback
  }
  return DEFAULT_CLOUD_API;
};

// ── Export semua stores ke plain object ────────────────────────────────────────

export const exportAllStores = async (): Promise<Record<string, any[]>> => {
  const db = await getDB();
  const result: Record<string, any[]> = {};
  for (const store of BACKUP_STORES) {
    result[store] = await db.getAll(store as any);
  }
  return result;
};

// ── Import semua stores dari plain object ─────────────────────────────────────

export const importAllStores = async (data: Record<string, any[]>): Promise<void> => {
  const db = await getDB();
  for (const store of BACKUP_STORES) {
    if (!Array.isArray(data[store])) continue;
    const tx = db.transaction(store as any, 'readwrite');
    await tx.objectStore(store as any).clear();
    for (const row of data[store]) {
      await (tx.objectStore(store as any) as any).put(row);
    }
    await tx.done;
  }
};

// ── Cek status koneksi ke cloud ───────────────────────────────────────────────

export const checkCloudStatus = async (): Promise<'online' | 'offline'> => {
  if (!navigator.onLine) return 'offline';

  try {
    const cloudUrl = await getCloudApiUrl();
    const ctrl = new AbortController();
    const timeout = setTimeout(() => ctrl.abort(), 12_000);

    let res: Response;
    if (isOfflineMode()) {
      // Mode offline: panggil GAS langsung (CORS dinonaktifkan oleh .bat launcher)
      res = await fetch(
        `${cloudUrl}?action=status&apiKey=${API_KEY}`,
        { signal: ctrl.signal },
      );
    } else {
      // Mode online: lewat proxy API server
      res = await fetch(
        `${PROXY_BASE}/cloud/status?url=${encodeURIComponent(cloudUrl)}`,
        { signal: ctrl.signal },
      );
    }
    clearTimeout(timeout);
    if (!res.ok) return 'offline';
    const json = await res.json();
    return json.online ? 'online' : 'offline';
  } catch {
    return 'offline';
  }
};

// ── Sync status lengkap ────────────────────────────────────────────────────────

export interface SyncStatusResult {
  status: 'online' | 'offline';
  lastBackup: number | null;
  autoBackupEnabled: boolean;
}

export const syncStatus = async (): Promise<SyncStatusResult> => {
  const [status, db] = await Promise.all([checkCloudStatus(), getDB()]);
  const [lastBackupEntry, autoEntry] = await Promise.all([
    db.get('settings', 'lastCloudBackup'),
    db.get('settings', 'autoCloudBackup'),
  ]);
  return {
    status,
    lastBackup: lastBackupEntry?.value ?? null,
    autoBackupEnabled: autoEntry?.value ?? false,
  };
};

// ── Backup ke Cloud ───────────────────────────────────────────────────────────

export const backupCloud = async (): Promise<void> => {
  const cloudUrl = await getCloudApiUrl();
  const database = await exportAllStores();

  const payload = JSON.stringify({
    action: 'restore',   // GAS doPost menggunakan 'restore' untuk operasi simpan
    apiKey: API_KEY,
    database,
  });

  let res: Response;
  if (isOfflineMode()) {
    // Mode offline: POST langsung ke GAS (CORS dinonaktifkan oleh .bat launcher)
    res = await fetch(cloudUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: payload,
      signal: AbortSignal.timeout(60_000),
    });
  } else {
    // Mode online: lewat proxy API server
    res = await fetch(
      `${PROXY_BASE}/cloud/backup?url=${encodeURIComponent(cloudUrl)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: payload,
        signal: AbortSignal.timeout(60_000),
      },
    );
  }

  if (!res.ok) {
    let errMsg = `Server merespons HTTP ${res.status}`;
    try {
      const j = await res.json();
      if (j?.error) errMsg = j.error;
    } catch { /* ignore */ }
    throw new Error(errMsg);
  }

  const json = await res.json();
  if (json?.success === false) {
    throw new Error(json.error || 'Upload gagal di sisi server');
  }

  const db = await getDB();
  await db.put('settings', { key: 'lastCloudBackup', value: Date.now() });
};

// ── Restore dari Cloud ────────────────────────────────────────────────────────
// KEAMANAN: data lokal TIDAK akan dihapus jika download gagal

export const restoreCloud = async (): Promise<void> => {
  const cloudUrl = await getCloudApiUrl();

  // GAS doGet dengan action=restore mengembalikan data yang tersimpan
  const restoreUrl = `${cloudUrl}?action=restore&apiKey=${API_KEY}`;

  let res: Response;
  if (isOfflineMode()) {
    // Mode offline: GET langsung ke GAS (CORS dinonaktifkan oleh .bat launcher)
    res = await fetch(restoreUrl, {
      method: 'GET',
      signal: AbortSignal.timeout(60_000),
    });
  } else {
    // Mode online: lewat proxy API server
    res = await fetch(
      `${PROXY_BASE}/cloud/restore?url=${encodeURIComponent(restoreUrl)}`,
      {
        method: 'GET',
        signal: AbortSignal.timeout(60_000),
      },
    );
  }

  if (!res.ok) {
    let errMsg = `Server merespons HTTP ${res.status} — data lokal tidak diubah`;
    try {
      const j = await res.json();
      if (j?.error) errMsg = j.error + ' — data lokal tidak diubah';
    } catch { /* ignore */ }
    throw new Error(errMsg);
  }

  let json: any;
  try {
    json = await res.json();
  } catch {
    throw new Error('Respons server bukan JSON yang valid — data lokal tidak diubah');
  }

  if (!json?.success) {
    throw new Error(json?.error || 'Download gagal di sisi server — data lokal tidak diubah');
  }

  const data: Record<string, any[]> = json.data;
  if (!data || typeof data !== 'object') {
    throw new Error('Format data dari server tidak valid — data lokal tidak diubah');
  }

  // 2. Restore — hanya dijalankan jika download berhasil
  await importAllStores(data);

  const db = await getDB();
  await db.put('settings', { key: 'lastCloudBackup', value: Date.now() });
};

// ── Auto Backup (panggil setelah perubahan data penting) ──────────────────────

export const triggerAutoBackup = async (): Promise<void> => {
  try {
    const db = await getDB();
    const autoEntry = await db.get('settings', 'autoCloudBackup');
    if (!autoEntry?.value) return;

    // Fire & forget — tidak memblokir caller, gagal secara senyap
    backupCloud().catch(() => { /* silent fail on auto-backup */ });
  } catch {
    // Silent fail
  }
};
