/**
 * Smart TrakCare fetch client.
 *
 * Automatically switches strategy based on runtime context:
 *  - file:// (offline standalone HTML)  → fetch TrakCare directly (CORS bypassed by bat file)
 *  - http:// (Replit / local server)    → backend proxy at /api/trakcare/...
 *
 * Import from here instead of calling fetch('/api/trakcare/...') directly.
 */

import { getDB } from './db';
import { parseInpatientHTML, parseIGDHTML, RawInpatientPatient, RawIGDPatient } from './trakcareParser';

// ── Default endpoint URLs ─────────────────────────────────────────────────────

export const DEFAULT_EP = {
  inpatient:        'https://apps.emc.id/trakcare/dashboard/dailyinpatient/trakcareANLT/hospital/4',
  igd:              'https://apps.emc.id/trakcare/dashboard/dailyemergencywaitingtime/trakcareANLT/hospital/4',
  medicalDischarge: 'https://apps.emc.id/trakcare/dashboard/dailyinpatient/trakcareANLT/hospital/4?medical=Y',
  nurseDischarge:   'https://apps.emc.id/trakcare/dashboard/dailyinpatient/trakcareANLT/hospital/4?nurse=Y',
  pharmacyDischarge:'https://apps.emc.id/trakcare/dashboard/dailyinpatient/trakcareANLT/hospital/4?pharmacy=Y',
};

// ── Offline detection ─────────────────────────────────────────────────────────

/** Returns true when the app is running as a local file:// standalone HTML. */
export function isOfflineMode(): boolean {
  return window.location.protocol === 'file:';
}

// ── Read configured endpoints from IndexedDB ──────────────────────────────────

export async function getEndpoints() {
  const db = await getDB();
  const get = async (key: string, def: string): Promise<string> =>
    (await db.get('settings', key))?.value || def;
  return {
    inpatient:        await get('endpointInpatient',        DEFAULT_EP.inpatient),
    igd:              await get('endpointIGD',              DEFAULT_EP.igd),
    medicalDischarge: await get('endpointMedicalDischarge', DEFAULT_EP.medicalDischarge),
    nurseDischarge:   await get('endpointNurseDischarge',   DEFAULT_EP.nurseDischarge),
    pharmacyDischarge:await get('endpointPharmacyDischarge',DEFAULT_EP.pharmacyDischarge),
  };
}

// ── Inpatient fetcher ─────────────────────────────────────────────────────────

/**
 * Fetch and parse any TrakCare inpatient-format page.
 * Works for the main patient list AND all discharge filter views (medical=Y etc.).
 *
 * Online  → POST to backend proxy  /api/trakcare/discharge?url=<encoded>
 * Offline → fetch URL directly in browser (CORS bypassed by .bat launcher)
 */
export async function fetchFromInpatientUrl(url: string): Promise<RawInpatientPatient[]> {
  if (isOfflineMode()) {
    const res = await fetch(url, { signal: AbortSignal.timeout(15_000) });
    if (!res.ok) throw new Error(`TrakCare responded with HTTP ${res.status}`);
    return parseInpatientHTML(await res.text());
  }

  // Online: backend proxy
  const res = await fetch(`/api/trakcare/discharge?url=${encodeURIComponent(url)}`);
  if (!res.ok) {
    const b = await res.json().catch(() => ({}));
    throw new Error(b?.error ?? `HTTP ${res.status}`);
  }
  return (await res.json()).patients ?? [];
}

// ── IGD fetcher ───────────────────────────────────────────────────────────────

/**
 * Fetch and parse TrakCare IGD waiting-time page.
 * Returns only patients who have a SPRI (transfer to inpatient) timer set.
 *
 * Online  → backend proxy  /api/trakcare/igd-patients?url=<encoded>
 * Offline → fetch URL directly in browser
 */
export async function fetchIGDData(url: string): Promise<RawIGDPatient[]> {
  if (isOfflineMode()) {
    const res = await fetch(url, { signal: AbortSignal.timeout(15_000) });
    if (!res.ok) throw new Error(`IGD responded with HTTP ${res.status}`);
    return parseIGDHTML(await res.text());
  }

  // Online: backend proxy
  const res = await fetch(`/api/trakcare/igd-patients?url=${encodeURIComponent(url)}`);
  if (!res.ok) {
    const b = await res.json().catch(() => ({}));
    throw new Error(b?.error ?? `HTTP ${res.status}`);
  }
  return (await res.json()).patients ?? [];
}

export type { RawInpatientPatient, RawIGDPatient };
