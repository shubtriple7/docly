@echo off
setlocal
cd /d "%~dp0"
title Docly Desktop Editors

if exist "%~dp0node_modules\electron\dist\electron.exe" (
    start "" "%~dp0node_modules\electron\dist\electron.exe" "%~dp0." %*
    exit /b 0
)

where electron >nul 2>nul
if %ERRORLEVEL% equ 0 (
    start "" electron "%~dp0." %*
    exit /b 0
)

where npx >nul 2>nul
if %ERRORLEVEL% equ 0 (
    start "" npx electron "%~dp0." %*
    exit /b 0
)

start "" "http://localhost:3000"
node "%~dp0server.js"
