$ErrorActionPreference = "Stop"

$backendRoot = Resolve-Path (Join-Path $PSScriptRoot "..\backend")
Push-Location $backendRoot
try {
    if (-not (Test-Path ".venv")) {
        python -m venv .venv
    }
    & ".\.venv\Scripts\python.exe" -m pip install --upgrade pip
    & ".\.venv\Scripts\python.exe" -m pip install ".[dev]"
    # Console executable is used only during the interactive first-time setup.
    & ".\.venv\Scripts\python.exe" -m PyInstaller `
        --noconfirm `
        --clean `
        --onedir `
        --name "buyer-checker-setup" `
        --distpath "dist\setup-console" `
        --collect-all keyring `
        --collect-all keyring.backends `
        --hidden-import "uvicorn.logging" `
        --hidden-import "uvicorn.loops.auto" `
        --hidden-import "uvicorn.protocols.http.auto" `
        --hidden-import "uvicorn.protocols.websockets.auto" `
        --paths "src" `
        "src\buyer_checker\__main__.py"

    # Windowed executable runs silently in the background after Windows logon.
    & ".\.venv\Scripts\python.exe" -m PyInstaller `
        --noconfirm `
        --clean `
        --onedir `
        --noconsole `
        --name "buyer-checker" `
        --collect-all keyring `
        --collect-all keyring.backends `
        --hidden-import "uvicorn.logging" `
        --hidden-import "uvicorn.loops.auto" `
        --hidden-import "uvicorn.protocols.http.auto" `
        --hidden-import "uvicorn.protocols.websockets.auto" `
        --paths "src" `
        "src\buyer_checker\__main__.py"

    Copy-Item `
        -LiteralPath "dist\setup-console\buyer-checker-setup\buyer-checker-setup.exe" `
        -Destination "dist\buyer-checker\buyer-checker-setup.exe" `
        -Force

    # PyInstaller intermediates are reproducible and must not leak into releases.
    Remove-Item -LiteralPath "dist\setup-console" -Recurse -Force
    Remove-Item -LiteralPath "build" -Recurse -Force
    Remove-Item -LiteralPath "buyer-checker.spec" -Force
    Remove-Item -LiteralPath "buyer-checker-setup.spec" -Force
}
finally {
    Pop-Location
}
