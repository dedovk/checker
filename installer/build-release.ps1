$ErrorActionPreference = "Stop"

$projectRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
$manifestPath = Join-Path $projectRoot "extension\manifest.json"
$manifest = Get-Content -Raw -Encoding utf8 -LiteralPath $manifestPath | ConvertFrom-Json
$version = $manifest.version
$releaseRoot = Join-Path $projectRoot "release"
$releaseDirectory = Join-Path $releaseRoot "BuyerChecker-$version"
$archivePath = "$releaseDirectory.zip"
$releaseRootFull = [IO.Path]::GetFullPath($releaseRoot).TrimEnd('\') + '\'
$releaseDirectoryFull = [IO.Path]::GetFullPath($releaseDirectory)
if (-not $releaseDirectoryFull.StartsWith($releaseRootFull, [StringComparison]::OrdinalIgnoreCase) -or
    (Split-Path -Leaf $releaseDirectoryFull) -notmatch '^BuyerChecker-[0-9.]+$') {
    throw "Unsafe release target: $releaseDirectoryFull"
}

& (Join-Path $PSScriptRoot "build-backend.ps1")
& (Join-Path $PSScriptRoot "build-extension.ps1")

if (Test-Path -LiteralPath $releaseDirectory) {
    Remove-Item -LiteralPath $releaseDirectory -Recurse -Force
}
if (Test-Path -LiteralPath $archivePath) {
    Remove-Item -LiteralPath $archivePath -Force
}

New-Item -ItemType Directory -Path $releaseDirectory | Out-Null
Copy-Item -LiteralPath (Join-Path $projectRoot "backend\dist\buyer-checker") `
    -Destination (Join-Path $releaseDirectory "backend") -Recurse
Copy-Item -LiteralPath (Join-Path $projectRoot "extension\dist") `
    -Destination (Join-Path $releaseDirectory "extension") -Recurse
Copy-Item -LiteralPath (Join-Path $PSScriptRoot "install-release.ps1") `
    -Destination (Join-Path $releaseDirectory "install.ps1")
Copy-Item -LiteralPath (Join-Path $PSScriptRoot "update.ps1") `
    -Destination (Join-Path $releaseDirectory "update.ps1")
Copy-Item -LiteralPath (Join-Path $PSScriptRoot "RELEASE-INSTRUCTIONS-UK.txt") `
    -Destination (Join-Path $releaseDirectory "README-UA.txt")

Compress-Archive -LiteralPath $releaseDirectory -DestinationPath $archivePath -CompressionLevel Optimal
Remove-Item -LiteralPath $releaseDirectory -Recurse -Force
Write-Host "Release created: $archivePath" -ForegroundColor Green
