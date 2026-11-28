# OCR Dependencies Setup Instructions

The Tesseract.js WASM binary and English language data are too large to bundle
in the repository. You must download them manually or run the included PowerShell
script before the extension will work.

---

## Option 1 - Automated Download (Recommended)

Open a PowerShell terminal, navigate to the `selectex/ocr/` directory, then run:

```powershell
cd path\to\selectex\ocr
powershell -ExecutionPolicy Bypass -File download-deps.ps1
```

The script downloads all required files and places them in the correct locations.

---

## Option 2 - Manual Download

Download each file from the URLs below and save it to the specified path
(relative to the `selectex/` project root).

| File to download | Save to |
|---|---|
| https://unpkg.com/tesseract.js@4.1.4/dist/tesseract.min.js | `ocr/tesseract.min.js` |
| https://unpkg.com/tesseract.js@4.1.4/dist/worker.min.js | `ocr/worker/tesseract-worker.js` |
| https://unpkg.com/tesseract.js-core@4.0.4/tesseract-core.wasm.js | `ocr/worker/tesseract-core.wasm.js` |
| https://tessdata.projectnaptha.com/4.0.0/eng.traineddata.gz | `ocr/lang/eng.traineddata.gz` |

---

## Final Directory Structure

After downloading, your `ocr/` folder should look like this:

```
ocr/
  tesseract.min.js              <- Tesseract.js main library
  ocr-engine.js                 <- Selectex OCR engine wrapper
  image-processor.js            <- Selectex image preprocessing
  download-deps.ps1             <- Download helper script
  SETUP_INSTRUCTIONS.md         <- This file
  worker/
    tesseract-worker.js         <- Tesseract worker script (replace stub)
    tesseract-core.wasm.js      <- Tesseract WASM core
  lang/
    eng.traineddata.gz          <- English language model
```

---

## Notes

- The extension uses Tesseract.js **v4** (not v5) for better stability with
  Chrome extension service workers.
- Language data is loaded from the local `ocr/lang/` directory - no internet
  connection is required after setup.
- To add more languages, download the corresponding `.traineddata.gz` file from
  `https://tessdata.projectnaptha.com/4.0.0/<lang>.traineddata.gz` and place
  it in `ocr/lang/`. Then update `ocrLanguage` in the extension settings.
