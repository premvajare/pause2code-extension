# download-deps.ps1
# Downloads the Tesseract.js v4 OCR dependencies required by the Selectex extension.
# Run this script from the selectex/ocr/ directory:
#   powershell -ExecutionPolicy Bypass -File download-deps.ps1

$ErrorActionPreference = 'Stop'

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Definition

function Download-File {
    param(
        [string]$Url,
        [string]$Destination
    )

    $destDir = Split-Path -Parent $Destination
    if (-not (Test-Path $destDir)) {
        New-Item -ItemType Directory -Path $destDir -Force | Out-Null
    }

    Write-Host "Downloading: $Url"
    Write-Host "         -> $Destination"

    try {
        Invoke-WebRequest -Uri $Url -OutFile $Destination -UseBasicParsing
        Write-Host "    OK"
    } catch {
        Write-Error "Failed to download $Url`n$($_.Exception.Message)"
        exit 1
    }
}

# Tesseract.js main library
Download-File `
    -Url         'https://unpkg.com/tesseract.js@4.1.4/dist/tesseract.min.js' `
    -Destination (Join-Path $scriptDir 'tesseract.min.js')

# Tesseract.js worker script
Download-File `
    -Url         'https://unpkg.com/tesseract.js@4.1.4/dist/worker.min.js' `
    -Destination (Join-Path $scriptDir 'worker\tesseract-worker.js')

# Tesseract WASM core
Download-File `
    -Url         'https://unpkg.com/tesseract.js-core@4.0.4/tesseract-core.wasm.js' `
    -Destination (Join-Path $scriptDir 'worker\tesseract-core.wasm.js')

# English language data
Download-File `
    -Url         'https://tessdata.projectnaptha.com/4.0.0/eng.traineddata.gz' `
    -Destination (Join-Path $scriptDir 'lang\eng.traineddata.gz')

Write-Host ""
Write-Host "Dependencies downloaded successfully."
Write-Host "You can now load the Selectex extension in Chrome."
