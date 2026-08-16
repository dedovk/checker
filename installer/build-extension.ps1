$ErrorActionPreference = "Stop"

$extensionRoot = Resolve-Path (Join-Path $PSScriptRoot "..\extension")
Push-Location $extensionRoot
try {
    npm ci
    npm run check
    npm test
    npm run build
}
finally {
    Pop-Location
}
