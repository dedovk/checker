$ErrorActionPreference = "Stop"

$currentIdentity = [Security.Principal.WindowsIdentity]::GetCurrent()
$principal = New-Object Security.Principal.WindowsPrincipal($currentIdentity)
if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
    $arguments = "-NoProfile -ExecutionPolicy Bypass -File `"$PSCommandPath`""
    Start-Process -FilePath "powershell.exe" -ArgumentList $arguments -Verb RunAs
    exit
}

$packageRoot = Split-Path -Parent $PSCommandPath
$backendSource = Join-Path $packageRoot "backend"
$extensionSource = Join-Path $packageRoot "extension"
$installRoot = Join-Path $env:LOCALAPPDATA "BuyerChecker"
$backendTarget = Join-Path $installRoot "backend"
$extensionTarget = Join-Path $installRoot "extension"

if (-not (Test-Path (Join-Path $backendSource "buyer-checker.exe")) -or
    -not (Test-Path (Join-Path $backendSource "buyer-checker-setup.exe"))) {
    throw "Package is damaged: backend executable was not found."
}
if (-not (Test-Path (Join-Path $extensionSource "manifest.json"))) {
    throw "Package is damaged: extension manifest was not found."
}

Write-Host "Installing Buyer Checker..." -ForegroundColor Cyan
New-Item -ItemType Directory -Force -Path $backendTarget | Out-Null
New-Item -ItemType Directory -Force -Path $extensionTarget | Out-Null

Get-ScheduledTask -TaskName "BuyerCheckerLocalBackend" -ErrorAction SilentlyContinue |
    Stop-ScheduledTask -ErrorAction SilentlyContinue
Get-CimInstance Win32_Process | Where-Object {
    $_.ExecutablePath -and $_.ExecutablePath.StartsWith($backendTarget, [StringComparison]::OrdinalIgnoreCase)
} | ForEach-Object {
    Stop-Process -Id $_.ProcessId -Force
}

Copy-Item -Path (Join-Path $backendSource "*") -Destination $backendTarget -Recurse -Force
Copy-Item -Path (Join-Path $extensionSource "*") -Destination $extensionTarget -Recurse -Force

$executable = Join-Path $backendTarget "buyer-checker.exe"
$taskName = "BuyerCheckerLocalBackend"
$taskUser = [Security.Principal.WindowsIdentity]::GetCurrent().Name
$action = New-ScheduledTaskAction -Execute $executable
$trigger = New-ScheduledTaskTrigger -AtLogOn -User $taskUser
$taskPrincipal = New-ScheduledTaskPrincipal -UserId $taskUser -LogonType Interactive -RunLevel Limited
$settings = New-ScheduledTaskSettingsSet `
    -ExecutionTimeLimit (New-TimeSpan -Days 3650) `
    -RestartCount 3 `
    -RestartInterval (New-TimeSpan -Minutes 1) `
    -StartWhenAvailable `
    -AllowStartIfOnBatteries `
    -DontStopIfGoingOnBatteries `
    -MultipleInstances IgnoreNew
Register-ScheduledTask `
    -TaskName $taskName `
    -Action $action `
    -Trigger $trigger `
    -Settings $settings `
    -Principal $taskPrincipal `
    -Description "Local backend for Buyer Checker browser extension" `
    -Force | Out-Null

Write-Host ""
Write-Host "API keys setup will open now." -ForegroundColor Yellow
Write-Host "Paste BlackPost and BlackBox keys. Press Enter to skip a key." -ForegroundColor Yellow
Write-Host "Save the Local token shown at the end." -ForegroundColor Yellow
Write-Host ""
& (Join-Path $backendTarget "buyer-checker-setup.exe") --setup

Start-ScheduledTask -TaskName $taskName
Start-Sleep -Seconds 2
try {
    $health = Invoke-RestMethod -Uri "http://127.0.0.1:8765/health" -TimeoutSec 5
    if ($health.status -ne "ok") { throw "Unexpected health response" }
} catch {
    throw "Installation finished, but the local backend did not start: $($_.Exception.Message)"
}

Set-Clipboard -Value $extensionTarget
Write-Host ""
Write-Host "Buyer Checker was installed successfully." -ForegroundColor Green
Write-Host "Extension folder (also copied to clipboard):" -ForegroundColor Cyan
Write-Host $extensionTarget
Write-Host ""
Write-Host "Next: open chrome://extensions, enable Developer mode, click Load unpacked, and select this folder."
Read-Host "Press Enter to close"
