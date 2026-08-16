$ErrorActionPreference = "Stop"

$projectRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
$backendBuild = Join-Path $projectRoot "backend\dist\buyer-checker"
$extensionBuild = Join-Path $projectRoot "extension\dist"
$installRoot = Join-Path $env:LOCALAPPDATA "BuyerChecker"
$backendTarget = Join-Path $installRoot "backend"
$extensionTarget = Join-Path $installRoot "extension"

if (-not (Test-Path $backendBuild)) {
    throw "Backend is not built. Run build-backend.ps1 first."
}
if (-not (Test-Path $extensionBuild)) {
    throw "Extension is not built. Run build-extension.ps1 first."
}

New-Item -ItemType Directory -Force -Path $installRoot | Out-Null
New-Item -ItemType Directory -Force -Path $backendTarget | Out-Null
New-Item -ItemType Directory -Force -Path $extensionTarget | Out-Null

Copy-Item -Path (Join-Path $backendBuild "*") -Destination $backendTarget -Recurse -Force
Copy-Item -Path (Join-Path $extensionBuild "*") -Destination $extensionTarget -Recurse -Force

$executable = Join-Path $backendTarget "buyer-checker.exe"
$taskName = "BuyerCheckerLocalBackend"
$taskUser = [Security.Principal.WindowsIdentity]::GetCurrent().Name
$action = New-ScheduledTaskAction -Execute $executable
$trigger = New-ScheduledTaskTrigger -AtLogOn -User $taskUser
$taskPrincipal = New-ScheduledTaskPrincipal -UserId $taskUser -LogonType Interactive -RunLevel Limited
$settings = New-ScheduledTaskSettingsSet -ExecutionTimeLimit (New-TimeSpan -Days 3650) -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1) -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -MultipleInstances IgnoreNew
Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $trigger -Settings $settings -Principal $taskPrincipal -Description "Local backend for Buyer Checker browser extension" -Force | Out-Null

Start-Process -FilePath (Join-Path $backendTarget "buyer-checker-setup.exe") -ArgumentList "--setup" -Wait
Start-ScheduledTask -TaskName $taskName

Write-Host ""
Write-Host "Installation completed." -ForegroundColor Green
Write-Host "Extension folder: $extensionTarget"
Write-Host "Open chrome://extensions, enable Developer mode, and click Load unpacked."
