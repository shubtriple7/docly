@echo off
title Install Docly Desktop Editors
cd /d "%~dp0"
echo Installing Docly Desktop Shortcuts and Registry Entries...
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0install.ps1"
pause
