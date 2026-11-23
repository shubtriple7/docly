# Docly Windows Installer Script
# Installs desktop shortcuts, Start Menu entry, and Windows Explorer document association

$ErrorActionPreference = "Stop"

$AppDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$ElectronExe = Join-Path $AppDir "node_modules\electron\dist\electron.exe"
$BatPath = Join-Path $AppDir "Docly.bat"
$IconPath = Join-Path $AppDir "assets\docly_icon.ico"

# Target executable: prefer native Electron binary for zero console flicker
$TargetExe = if (Test-Path $ElectronExe) { $ElectronExe } else { $BatPath }
$TargetArgs = if (Test-Path $ElectronExe) { "`"$AppDir`"" } else { "" }

Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host "         Installing Docly Desktop Editors                 " -ForegroundColor Yellow
Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host "App Directory: $AppDir"
Write-Host "Executable:    $TargetExe"
Write-Host "Icon:          $IconPath"
Write-Host ""

$WshShell = New-Object -ComObject WScript.Shell

# 1. Desktop Shortcut
$DesktopFolder = [Environment]::GetFolderPath("Desktop")
$DesktopShortcutPath = Join-Path $DesktopFolder "Docly.lnk"

$Shortcut = $WshShell.CreateShortcut($DesktopShortcutPath)
$Shortcut.TargetPath = $TargetExe
if ($TargetArgs) { $Shortcut.Arguments = $TargetArgs }
$Shortcut.WorkingDirectory = $AppDir
$Shortcut.IconLocation = "$IconPath, 0"
$Shortcut.Description = "Docly — ONLYOFFICE Desktop Editors Suite"
$Shortcut.Save()
Write-Host "[✓] Created Native Desktop shortcut: $DesktopShortcutPath" -ForegroundColor Green

# 2. Start Menu Shortcut
$StartMenuPrograms = [Environment]::GetFolderPath("Programs")
$StartMenuShortcutPath = Join-Path $StartMenuPrograms "Docly.lnk"

$StartShortcut = $WshShell.CreateShortcut($StartMenuShortcutPath)
$StartShortcut.TargetPath = $TargetExe
if ($TargetArgs) { $StartShortcut.Arguments = $TargetArgs }
$StartShortcut.WorkingDirectory = $AppDir
$StartShortcut.IconLocation = "$IconPath, 0"
$StartShortcut.Description = "Docly — ONLYOFFICE Desktop Editors Suite"
$StartShortcut.Save()
Write-Host "[✓] Created Start Menu shortcut: $StartMenuShortcutPath" -ForegroundColor Green

# 3. Windows Explorer Context Menus ("Edit in Docly" for .docx, .xlsx, .pdf)
$extensions = @(".docx", ".xlsx", ".pdf")
foreach ($ext in $extensions) {
    try {
        $RegPath = "HKCU:\Software\Classes\SystemFileAssociations\$ext\shell\Docly"
        New-Item -Path $RegPath -Force | Out-Null
        Set-ItemProperty -Path $RegPath -Name "(Default)" -Value "Edit in Docly"
        Set-ItemProperty -Path $RegPath -Name "Icon" -Value $IconPath
        
        $CmdPath = Join-Path $RegPath "command"
        New-Item -Path $CmdPath -Force | Out-Null
        if (Test-Path $ElectronExe) {
            Set-ItemProperty -Path $CmdPath -Name "(Default)" -Value "`"$ElectronExe`" `"$AppDir`" `"%1`""
        } else {
            Set-ItemProperty -Path $CmdPath -Name "(Default)" -Value "`"$BatPath`" `"%1`""
        }
        Write-Host "[✓] Registered Windows Explorer Right-Click 'Edit in Docly' for $ext files" -ForegroundColor Green
    } catch {
        Write-Host "[!] Note: Could not register registry association for $ext (skipped)" -ForegroundColor Yellow
    }
}

Write-Host ""
Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host "  Installation Complete!                                 " -ForegroundColor Green
Write-Host "  You can now launch Docly directly from your Desktop,   " -ForegroundColor White
Write-Host "  Start Menu, or right-click any .docx/.xlsx/.pdf file!  " -ForegroundColor White
Write-Host "==========================================================" -ForegroundColor Cyan
