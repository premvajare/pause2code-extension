<div align="center">

<img src="assets/banner.svg" alt="Pause2Code - Universal Video Text & Code Extractor" width="100%" />

<br />
<br />

[![Manifest V3](https://img.shields.io/badge/Chrome-Manifest%20V3-3B82F6?style=for-the-badge&logo=googlechrome&logoColor=white)](https://developer.chrome.com/docs/extensions/mv3/intro/)
[![OCR Engine](https://img.shields.io/badge/OCR-Tesseract.js%20v4%20WASM-06B6D4?style=for-the-badge)](https://github.com/naptha/tesseract.js)
[![Privacy](https://img.shields.io/badge/Privacy-100%25%20Local%20%7C%20Zero%20AI%20APIs-10B981?style=for-the-badge)](#privacy--security)
[![License: MIT](https://img.shields.io/badge/License-MIT-F59E0B?style=for-the-badge)](LICENSE)

<br />

[![LinkedIn](https://img.shields.io/badge/LinkedIn-premvajare-0A66C2?style=flat-square&logo=linkedin&logoColor=white)](https://www.linkedin.com/in/premvajare)
[![Instagram](https://img.shields.io/badge/Instagram-prem__vajare__14-E4405F?style=flat-square&logo=instagram&logoColor=white)](https://www.instagram.com/prem_vajare_14)

</div>

---

## Overview

**Pause2Code** (Selectex Engine) is a privacy-first Chrome Extension built on **Manifest V3** that lets you pause any HTML5 video (YouTube, coding tutorials, online courses, local HTML5 players) and extract **text or programming code** (Java, JavaScript, Python, etc.) directly from the video frame.

Unlike cloud-based OCR tools, **Pause2Code runs 100% locally in your browser** using a bundled **Tesseract.js WebAssembly** engine inside a privileged MV3 Offscreen Document—zero external API calls, zero API keys, and zero tracking.

---

## Key Features

| Feature | Description |
| :--- | :--- |
| **Universal Video Detection** | Automatically detects HTML5 `<video>` elements, SPAs, and dynamically loaded players via `MutationObserver` and `ResizeObserver`. |
| **Code Recognition Mode** | Built specifically for coding tutorials: auto-inverts dark IDE themes, boosts colored syntax keywords, applies a 3x3 sharpening pass, adds white margins, and disables English dictionary autocorrect so identifiers (`System.out.println`, `getElementById`, `ArrayList`) stay intact. |
| **100% Offline & Local OCR** | All Tesseract.js scripts, Web Workers, WASM binaries, and trained language models are bundled locally. |
| **CSP-Immune Offscreen Pipeline** | Runs OCR inside an isolated MV3 Offscreen Document (`ocr/offscreen.html`) so strict website Content Security Policies (e.g., YouTube) never block WebAssembly or Workers. |
| **High-DPI Accurate Cropping** | Scales normalized selection boxes against physical screenshot dimensions (`naturalWidth` / `naturalHeight`) for crisp crops on 125%, 150%, and Retina displays, with direct `<video>` frame fallback. |
| **Editable Floating Panel** | Review and fix extracted text or code in a monospace editor with **Copy All**, **Select All**, **Clear**, and **Retry** actions. |
| **Local Extraction History** | Searchable history log (up to 50 recent entries) stored in `chrome.storage.local` with timestamps, source URLs, copy, and delete controls. |
| **Dark & Light Themes** | Clean, responsive UI across the Popup, Settings, and History pages. |

---

## Architecture & Extraction Pipeline

```mermaid
flowchart LR
    A[User Pauses Video] --> B[Click Extract Text or Press Alt+S]
    B --> C[Rubber-Band Region Selection]
    C --> D[captureVisibleTab / Video Frame Fallback]
    D --> E[Canvas Upscale + Code Mode Filters]
    E --> F[MV3 Offscreen Document]
    F --> G[Local Tesseract.js WASM Worker]
    G --> H[Editable Floating Panel + Local History]
```

### How Code Recognition Mode Works

```
Dark IDE Frame (VS Code / IntelliJ / YouTube)
  ├── 1. Sample luminance -> detect dark background (< 128)
  ├── 2. Boost colored syntax keywords (blue/purple/red) via max-channel mix
  ├── 3. Invert to dark text on white background
  ├── 4. Upscale 2x-3x + 3x3 Unsharp Mask + 24px white padding
  └── 5. Tesseract with load_system_dawg=0 & load_freq_dawg=0 (no autocorrect)
```

---

## Installation (Load Unpacked in Chrome)

Because all OCR binaries and English language data (`eng.traineddata` / `eng.traineddata.gz`) are included in the repository, it works immediately after cloning:

1. **Clone the repository:**
   ```bash
   git clone https://github.com/premvajare/pause2code-extension.git
   cd pause2code-extension
   ```
2. Open Chrome and navigate to:
   ```text
   chrome://extensions
   ```
3. Enable **Developer mode** (top-right toggle).
4. Click **Load unpacked** and select the cloned `pause2code-extension` folder.
5. *(Optional)* If you plan to test on local `file://` HTML pages (such as `test/test-video.html`), click **Details** on the extension card and enable **Allow access to file URLs**.

> **Note:** If you ever need to re-download the Tesseract.js v4 dependencies, run:
> ```powershell
> cd ocr
> powershell -ExecutionPolicy Bypass -File download-deps.ps1
> ```

---

## Usage & Shortcuts

1. Open any webpage with a video (e.g., YouTube or `test/test-video.html`).
2. **Pause** the video on the frame containing text or code.
3. Click the floating **Extract Text** button at the top-left of the video, or press **`Alt + S`** (or right-click -> *Extract Text from Video*).
4. Drag a rectangle around the text or code block.
5. Edit if needed and click **Copy All**.

| Shortcut | Action |
| :--- | :--- |
| `Alt + S` | Activate text extraction on the active tab |
| `Escape` | Cancel region selection or close the extraction panel |
| `Ctrl + C` | Copy selected text inside the editable panel |

---

## Project Structure

```text
pause2code-extension/
├── manifest.json                 # Chrome Extension Manifest V3 configuration
├── LICENSE                       # MIT License
├── README.md                     # Documentation
├── assets/
│   ├── banner.svg                # Project banner
│   └── icons/                    # Extension icons (16, 48, 128 PNG & SVG)
├── background/
│   └── service-worker.js         # Storage, tab capture, shortcuts, offscreen routing
├── content/
│   ├── content.js                # Capture, Canvas preprocessing, panel orchestrator
│   ├── content.css               # Scoped overlay, button, and panel styles
│   ├── video-detector.js         # MutationObserver + ResizeObserver video tracker
│   └── selection-handler.js      # Crosshair rubber-band selection handler
├── ocr/
│   ├── tesseract.min.js          # Local Tesseract.js v4 library
│   ├── ocr-engine.js             # Tesseract wrapper with Code Mode parameters
│   ├── image-processor.js        # Canvas image preprocessing utilities
│   ├── offscreen.html            # Privileged MV3 offscreen host
│   ├── offscreen.js              # Offscreen OCR message handler
│   ├── download-deps.ps1         # Dependency download helper
│   ├── worker/                   # Tesseract Web Worker & WASM binaries
│   └── lang/                     # Local eng.traineddata(.gz) models
├── popup/                        # Extension toolbar popup (HTML/CSS/JS)
├── settings/                     # Full-page settings & preprocessing controls
├── history/                      # Searchable local extraction history
└── test/
    └── test-video.html           # Built-in HTML5 video & code OCR test bench
```

---

## Supported & Unsupported Scenarios

| Scenario | Status | Notes |
| :--- | :--- | :--- |
| **YouTube & HTML5 Video Players** | Supported | Uses `captureVisibleTab` + Offscreen OCR pipeline. |
| **Dark IDE Coding Tutorials** | Supported | Handled by Code Recognition Mode auto-inversion and sharpening. |
| **SPAs & Dynamically Loaded Videos** | Supported | Tracked via `MutationObserver` and `ResizeObserver`. |
| **Multiple Videos on One Page** | Supported | Each video gets an independent floating trigger button. |
| **Local `file://` Video Pages** | Supported | Works via direct `<video>` frame fallback or with file URL access enabled. |
| **DRM-Protected Streams (Netflix, Prime)** | Unsupported | Browser security blacks out protected hardware-decoded frames. |
| **Chrome Internal Pages (`chrome://`)** | Unsupported | Chrome blocks content scripts on internal browser pages. |

---

## Privacy & Security

- **Zero External API Calls:** No OpenAI, Gemini, Claude, or third-party OCR APIs.
- **No Telemetry:** Zero analytics, tracking pixels, or remote logging.
- **Local Storage Only:** Settings (`chrome.storage.sync`) and history (`chrome.storage.local`) never leave your browser.

---

## Author & Connect

Created by **Prem Vajare**

- **LinkedIn:** [linkedin.com/in/premvajare](https://www.linkedin.com/in/premvajare)
- **Instagram:** [@prem_vajare_14](https://www.instagram.com/prem_vajare_14)
- **GitHub:** [github.com/premvajare/pause2code-extension](https://github.com/premvajare/pause2code-extension)

---

## License

This project is licensed under the **MIT License** — see the [LICENSE](LICENSE) file for details.
