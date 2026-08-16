$ErrorActionPreference = "Stop"

$currentIdentity = [Security.Principal.WindowsIdentity]::GetCurrent()
$adminPrincipal = New-Object Security.Principal.WindowsPrincipal($currentIdentity)
if (-not $adminPrincipal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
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
$sourceExecutable = Join-Path $backendSource "buyer-checker.exe"
$sourceManifest = Join-Path $extensionSource "manifest.json"

if (-not (Test-Path -LiteralPath $sourceExecutable) -or -not (Test-Path -LiteralPath $sourceManifest)) {
    throw "Package is damaged: backend or extension files were not found."
}

$manifest = Get-Content -Raw -Encoding utf8 -LiteralPath $sourceManifest | ConvertFrom-Json
Write-Host "Updating Buyer Checker to extension version $($manifest.version)..." -ForegroundColor Cyan

New-Item -ItemType Directory -Force -Path $backendTarget | Out-Null
New-Item -ItemType Directory -Force -Path $extensionTarget | Out-Null

$taskName = "BuyerCheckerLocalBackend"
Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue |
    Stop-ScheduledTask -ErrorAction SilentlyContinue

$deadline = (Get-Date).AddSeconds(8)
do {
    $running = Get-CimInstance Win32_Process | Where-Object {
        $_.ExecutablePath -and $_.ExecutablePath.StartsWith($backendTarget, [StringComparison]::OrdinalIgnoreCase)
    }
    foreach ($process in $running) {
        Stop-Process -Id $process.ProcessId -Force -ErrorAction SilentlyContinue
    }
    if (-not $running) { break }
    Start-Sleep -Milliseconds 300
} while ((Get-Date) -lt $deadline)

Copy-Item -Path (Join-Path $backendSource "*") -Destination $backendTarget -Recurse -Force
Copy-Item -Path (Join-Path $extensionSource "*") -Destination $extensionTarget -Recurse -Force

$executable = Join-Path $backendTarget "buyer-checker.exe"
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

Start-ScheduledTask -TaskName $taskName
$health = $null
for ($attempt = 0; $attempt -lt 10 -and -not $health; $attempt += 1) {
    Start-Sleep -Seconds 1
    try {
        $health = Invoke-RestMethod -Uri "http://127.0.0.1:8765/health" -TimeoutSec 2
    } catch {
        $health = $null
    }
}
if (-not $health -or $health.status -ne "ok") {
    throw "The local backend did not start."
}

$installedManifest = Get-Content -Raw -Encoding utf8 -LiteralPath (Join-Path $extensionTarget "manifest.json") |
    ConvertFrom-Json
if ($installedManifest.version -ne $manifest.version) {
    throw "Extension files were not updated to the expected version."
}

Write-Host ""
Write-Host "Buyer Checker updated successfully." -ForegroundColor Green
Write-Host "Backend version: $($health.version)"
Write-Host "Extension version: $($installedManifest.version)"
Write-Host "Open chrome://extensions and click Reload on Buyer Checker." -ForegroundColor Yellow
Read-Host "Press Enter to close"
