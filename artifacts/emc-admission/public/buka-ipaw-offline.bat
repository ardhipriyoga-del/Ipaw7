@echo off

chcp 65001 >nul

title IPAW Offline Launcher

echo.

echo ==========================================

echo        IP ADMISSION WORKSPACE

echo        Offline + Cloud Sync Mode

echo ==========================================

echo.

:: ==============================

:: Cari Google Chrome

:: ==============================

set "CHROME="

if exist "%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe" (

    set "CHROME=%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe"

)

if not defined CHROME if exist "C:\Program Files\Google\Chrome\Application\chrome.exe" (

    set "CHROME=C:\Program Files\Google\Chrome\Application\chrome.exe"

)

if not defined CHROME if exist "C:\Program Files (x86)\Google\Chrome\Application\chrome.exe" (

    set "CHROME=C:\Program Files (x86)\Google\Chrome\Application\chrome.exe"

)

if not defined CHROME (

    echo Chrome tidak ditemukan.

    pause

    exit /b

)

:: ==============================

:: Cek File IPAW

:: ==============================

set "APP_FILE=%~dp0ipaw.html"

if not exist "%APP_FILE%" (

    echo.

    echo File ipaw.html tidak ditemukan.

    echo Pastikan file berada satu folder dengan launcher.

    echo.

    pause

    exit /b

)

:: ==============================

:: Chrome Profile IPAW

:: ==============================

set "PROFILE_DIR=%~dp0IPAW_Chrome_Profile"

if not exist "%PROFILE_DIR%" (

    mkdir "%PROFILE_DIR%"

)

:: ==============================

:: Cek Internet

:: ==============================

echo Mengecek koneksi cloud...

ping script.google.com -n 1 >nul

if %errorlevel%==0 (

    echo Status Cloud : ONLINE

) else (

    echo Status Cloud : OFFLINE

)

echo.

echo Membuka IPAW...

echo.

:: ==============================

:: Jalankan IPAW

:: ==============================

start "" "%CHROME%" ^

--user-data-dir="%PROFILE_DIR%" ^

--disable-web-security ^

--allow-file-access-from-files ^

--allow-running-insecure-content ^

--disable-features=BlockInsecurePrivateNetworkRequests ^

--disable-features=OutOfBlinkCors ^

--disable-extensions ^

--disable-background-networking ^

--disable-sync ^

--no-first-run ^

--no-default-browser-check ^

--disable-popup-blocking ^

--app="file:///%APP_FILE:\=/%"

exit
