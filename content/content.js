// content.js
// Main orchestrator for the Selectex extension content script.
// Relies on SelectexVideoDetector (video-detector.js) and
// SelectexSelectionHandler (selection-handler.js) being injected first.

(function () {
    'use strict';

    if (window.__selectexLoaded) {
        return;
    }
    window.__selectexLoaded = true;

    // ------------------------------------------------------------------ //
    // State
    // ------------------------------------------------------------------ //

    let settings = null;
    let detector = null;
    let overlay = null;
    let selectionHandler = null;
    let panel = null;
    let currentVideoEl = null;
    let isExtracting = false;
    let toastTimeout = null;

    // ------------------------------------------------------------------ //
    // Bootstrap
    // ------------------------------------------------------------------ //

    function isContextValid() {
        try {
            return !!(typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.id);
        } catch (e) {
            return false;
        }
    }

    function safeSendMessage(message, callback) {
        if (!isContextValid()) {
            isExtracting = false;
            showToast('Selectex was reloaded. Please refresh this page.');
            return false;
        }
        try {
            chrome.runtime.sendMessage(message, (response) => {
                if (typeof callback === 'function') {
                    callback(response);
                }
            });
            return true;
        } catch (err) {
            isExtracting = false;
            if (err && err.message && err.message.includes('Extension context invalidated')) {
                showToast('Selectex was reloaded. Please refresh this page.');
            } else {
                console.warn('[Selectex] Message failed:', err);
            }
            return false;
        }
    }

    function applySettingsUpdate(newSettings) {
        if (!newSettings) return;
        settings = newSettings;
        if (settings.enabled && settings.showButton !== false) {
            if (detector) detector.start();
        } else {
            if (detector) detector.stop();
            if (overlay) overlay.style.display = 'none';
            if (selectionHandler) selectionHandler.cancel();
            closePanel();
        }
    }

    function init() {
        safeSendMessage({ type: 'GET_SETTINGS' }, (response) => {
            if (chrome.runtime.lastError) {
                console.warn('[Selectex] Could not reach background:', chrome.runtime.lastError.message);
                return;
            }

            // Background returns { settings: { ... } }
            settings = (response && response.settings) ? response.settings : { enabled: true, showButton: true };

            buildOverlay();
            document.addEventListener('selectex:activate', onActivate);
            chrome.runtime.onMessage.addListener(onChromeMessage);

            detector = new window.SelectexVideoDetector();
            applySettingsUpdate(settings);

            if (chrome.storage && chrome.storage.onChanged) {
                chrome.storage.onChanged.addListener((changes, areaName) => {
                    if (areaName === 'sync' && changes.settings && changes.settings.newValue) {
                        applySettingsUpdate(changes.settings.newValue);
                    }
                });
            }
        });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }

    // ------------------------------------------------------------------ //
    // Overlay construction (created once, reused)
    // ------------------------------------------------------------------ //

    function buildOverlay() {
        overlay = document.createElement('div');
        overlay.className = 'selectex-overlay';
        overlay.style.display = 'none';
        document.body.appendChild(overlay);

        selectionHandler = new window.SelectexSelectionHandler(overlay);
    }

    // ------------------------------------------------------------------ //
    // Activation
    // ------------------------------------------------------------------ //

    function onActivate(e) {
        const videoEl = e.detail && e.detail.videoEl;
        activateExtraction(videoEl);
    }

    function onChromeMessage(message, sender, sendResponse) {
        if (!message) return false;
        if (message.type === 'ACTIVATE_EXTRACTION') {
            activateExtraction(null);
            sendResponse({ ok: true });
        } else if (message.type === 'SETTINGS_UPDATED' && message.settings) {
            applySettingsUpdate(message.settings);
            sendResponse({ ok: true });
        }
        return false;
    }

    function activateExtraction(videoEl) {
        if (settings && settings.enabled === false) {
            showToast('Selectex is disabled. Enable it from the extension popup.');
            return;
        }
        if (isExtracting) return;

        // If no specific video provided, pick the active/paused video with real dimensions
        if (!videoEl) {
            const allVideos = Array.from(document.querySelectorAll('video'))
                .filter((v) => {
                    const r = v.getBoundingClientRect();
                    return (r.width > 50 && r.height > 50) || v.videoWidth > 50;
                });
            videoEl = allVideos.find((v) => v.paused) || allVideos[0] || null;
        }

        if (!videoEl) {
            showToast('No video found on this page.');
            return;
        }

        if (!videoEl.paused) {
            showToast('Please pause the video first.');
            return;
        }

        currentVideoEl = videoEl;
        isExtracting = true;

        // Show overlay and start selection
        overlay.style.display = 'block';

        selectionHandler.startSelection((rect) => {
            overlay.style.display = 'none';

            if (!rect) {
                // User cancelled
                isExtracting = false;
                return;
            }

            captureAndExtract(currentVideoEl, rect);
        });
    }

    // ------------------------------------------------------------------ //
    // Capture & extract pipeline
    // ------------------------------------------------------------------ //

    function captureAndExtract(videoEl, selectionRect) {
        showExtractionPanel(null, true);

        const sent = safeSendMessage({ type: 'CAPTURE_TAB' }, (response) => {
            if (!chrome.runtime.lastError && response && response.dataUrl) {
                processImageAndOcr(response.dataUrl, selectionRect);
                return;
            }

            const errMsg = (chrome.runtime.lastError && chrome.runtime.lastError.message)
                || (response && response.error)
                || 'Capture failed.';
            console.warn('[Selectex] Tab capture failed, trying direct video frame fallback:', errMsg);

            if (!tryDirectVideoCapture(videoEl, selectionRect, errMsg)) {
                showExtractionPanel(null, false, errMsg);
                isExtracting = false;
            }
        });

        if (!sent) {
            closePanel();
        }
    }

    function tryDirectVideoCapture(videoEl, selectionRect, tabCaptureError) {
        if (!videoEl || !videoEl.videoWidth || !videoEl.videoHeight) {
            return false;
        }

        try {
            const vRect = videoEl.getBoundingClientRect();
            const vpW = window.innerWidth;
            const vpH = window.innerHeight;

            const selLeft = selectionRect.x * vpW;
            const selTop = selectionRect.y * vpH;
            const selW = selectionRect.width * vpW;
            const selH = selectionRect.height * vpH;

            const scaleX = videoEl.videoWidth / vRect.width;
            const scaleY = videoEl.videoHeight / vRect.height;

            const cropX = Math.max(0, Math.round((selLeft - vRect.left) * scaleX));
            const cropY = Math.max(0, Math.round((selTop - vRect.top) * scaleY));
            const cropW = Math.min(videoEl.videoWidth - cropX, Math.max(1, Math.round(selW * scaleX)));
            const cropH = Math.min(videoEl.videoHeight - cropY, Math.max(1, Math.round(selH * scaleY)));

            if (cropW <= 0 || cropH <= 0) {
                return false;
            }

            const baseScale = (settings && settings.preprocessing && settings.preprocessing.scale) ? settings.preprocessing.scale : 2;
            const scale = (cropH < 120 && baseScale < 3) ? 3 : baseScale;
            const codeMode = !settings || settings.codeMode !== false;
            const pad = 24;

            const scaledW = cropW * scale;
            const scaledH = cropH * scale;

            const workCanvas = document.createElement('canvas');
            workCanvas.width = scaledW;
            workCanvas.height = scaledH;
            const workCtx = workCanvas.getContext('2d', { willReadFrequently: true });
            workCtx.imageSmoothingEnabled = true;
            workCtx.imageSmoothingQuality = 'high';
            workCtx.drawImage(videoEl, cropX, cropY, cropW, cropH, 0, 0, scaledW, scaledH);

            applyPreprocessing(workCtx, scaledW, scaledH, codeMode);

            const finalCanvas = document.createElement('canvas');
            finalCanvas.width = scaledW + pad * 2;
            finalCanvas.height = scaledH + pad * 2;
            const finalCtx = finalCanvas.getContext('2d');
            finalCtx.fillStyle = '#ffffff';
            finalCtx.fillRect(0, 0, finalCanvas.width, finalCanvas.height);
            finalCtx.drawImage(workCanvas, pad, pad);

            const croppedDataUrl = finalCanvas.toDataURL('image/png');
            sendToOcr(croppedDataUrl);
            return true;
        } catch (err) {
            console.warn('[Selectex] Direct video capture fallback failed:', err.message, '| Tab capture error:', tabCaptureError);
            return false;
        }
    }

    function processImageAndOcr(dataUrl, selectionRect) {
        const img = new Image();

        img.onload = function () {
            try {
                // captureVisibleTab returns an image in physical device pixels,
                // so scale normalized selection coordinates against naturalWidth/Height.
                const imgW = img.naturalWidth;
                const imgH = img.naturalHeight;

                const cropX = Math.round(selectionRect.x * imgW);
                const cropY = Math.round(selectionRect.y * imgH);
                const cropW = Math.max(1, Math.round(selectionRect.width * imgW));
                const cropH = Math.max(1, Math.round(selectionRect.height * imgH));

                const baseScale = (settings && settings.preprocessing && settings.preprocessing.scale) ? settings.preprocessing.scale : 2;
                const scale = (cropH < 120 && baseScale < 3) ? 3 : baseScale;
                const codeMode = !settings || settings.codeMode !== false;
                const pad = 24;

                const scaledW = cropW * scale;
                const scaledH = cropH * scale;

                const workCanvas = document.createElement('canvas');
                workCanvas.width = scaledW;
                workCanvas.height = scaledH;

                const workCtx = workCanvas.getContext('2d', { willReadFrequently: true });
                workCtx.imageSmoothingEnabled = true;
                workCtx.imageSmoothingQuality = 'high';
                workCtx.drawImage(img, cropX, cropY, cropW, cropH, 0, 0, scaledW, scaledH);

                applyPreprocessing(workCtx, scaledW, scaledH, codeMode);

                // Add a clean white border around the processed region so Tesseract
                // does not clip characters touching the selection edges.
                const finalCanvas = document.createElement('canvas');
                finalCanvas.width = scaledW + pad * 2;
                finalCanvas.height = scaledH + pad * 2;
                const finalCtx = finalCanvas.getContext('2d');
                finalCtx.fillStyle = '#ffffff';
                finalCtx.fillRect(0, 0, finalCanvas.width, finalCanvas.height);
                finalCtx.drawImage(workCanvas, pad, pad);

                const croppedDataUrl = finalCanvas.toDataURL('image/png');
                sendToOcr(croppedDataUrl);
            } catch (err) {
                showExtractionPanel(null, false, 'Image processing error: ' + err.message);
                isExtracting = false;
            }
        };

        img.onerror = function () {
            showExtractionPanel(null, false, 'Failed to load captured screenshot.');
            isExtracting = false;
        };

        img.src = dataUrl;
    }

    function applyPreprocessing(ctx, width, height, codeMode) {
        const useGrayscale = !settings || !settings.preprocessing || settings.preprocessing.grayscale !== false;
        const useContrast = !settings || !settings.preprocessing || settings.preprocessing.contrast !== false;
        const useThreshold = !!(settings && settings.preprocessing && settings.preprocessing.threshold);

        const imageData = ctx.getImageData(0, 0, width, height);
        const data = imageData.data;

        // Sample pixel luminance to detect dark-mode IDEs / dark video frames.
        let lumSum = 0;
        let sampleCount = 0;
        const step = 16;
        for (let i = 0; i < data.length; i += step) {
            lumSum += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
            sampleCount++;
        }
        const isDarkBg = sampleCount > 0 && (lumSum / sampleCount) < 128;

        for (let i = 0; i < data.length; i += 4) {
            let r = data[i];
            let g = data[i + 1];
            let b = data[i + 2];

            // For dark-mode code (colored keywords on dark background), use max channel
            // so blue/purple/red syntax highlighting stays bright before inverting.
            if (isDarkBg && codeMode) {
                const bright = Math.max(r, g, b);
                const lum = 0.299 * r + 0.587 * g + 0.114 * b;
                const mixed = 0.65 * bright + 0.35 * lum;
                r = mixed;
                g = mixed;
                b = mixed;
            } else if (useGrayscale) {
                const gray = 0.299 * r + 0.587 * g + 0.114 * b;
                r = gray;
                g = gray;
                b = gray;
            }

            // Tesseract performs best on dark text over a light background.
            if (isDarkBg) {
                r = 255 - r;
                g = 255 - g;
                b = 255 - b;
            }

            if (useContrast) {
                const factor = codeMode ? 1.75 : 1.5;
                r = clamp((r - 128) * factor + 128);
                g = clamp((g - 128) * factor + 128);
                b = clamp((b - 128) * factor + 128);
            }

            if (useThreshold) {
                const lum = 0.299 * r + 0.587 * g + 0.114 * b;
                const bw = lum >= 128 ? 255 : 0;
                r = bw;
                g = bw;
                b = bw;
            }

            data[i] = r;
            data[i + 1] = g;
            data[i + 2] = b;
        }

        ctx.putImageData(imageData, 0, 0);

        if (codeMode && width > 2 && height > 2) {
            applySharpen(ctx, width, height);
        }
    }

    function applySharpen(ctx, width, height) {
        const srcData = ctx.getImageData(0, 0, width, height);
        const src = srcData.data;
        const dstData = ctx.createImageData(width, height);
        const dst = dstData.data;

        // 3x3 light sharpen kernel: [0, -0.5, 0, -0.5, 3, -0.5, 0, -0.5, 0]
        const w4 = width * 4;
        for (let y = 0; y < height; y++) {
            for (let x = 0; x < width; x++) {
                const idx = (y * width + x) * 4;
                if (x === 0 || y === 0 || x === width - 1 || y === height - 1) {
                    dst[idx] = src[idx];
                    dst[idx + 1] = src[idx + 1];
                    dst[idx + 2] = src[idx + 2];
                    dst[idx + 3] = src[idx + 3];
                    continue;
                }
                for (let c = 0; c < 3; c++) {
                    const val = 3 * src[idx + c]
                        - 0.5 * src[idx - 4 + c]
                        - 0.5 * src[idx + 4 + c]
                        - 0.5 * src[idx - w4 + c]
                        - 0.5 * src[idx + w4 + c];
                    dst[idx + c] = clamp(val);
                }
                dst[idx + 3] = src[idx + 3];
            }
        }
        ctx.putImageData(dstData, 0, 0);
    }

    function clamp(value) {
        return Math.max(0, Math.min(255, Math.round(value)));
    }

    function sendToOcr(imageDataUrl) {
        const ocrLanguage = (settings && settings.ocrLanguage) || 'eng';
        const codeMode = !settings || settings.codeMode !== false;

        // First try the background offscreen document, which runs in the extension
        // origin and is immune to website Content Security Policy (CSP).
        safeSendMessage({ type: 'RUN_OCR', imageDataUrl, ocrLanguage, codeMode }, (response) => {
            if (!chrome.runtime.lastError && response && response.success) {
                const text = (response.text || '').trim();
                isExtracting = false;
                showExtractionPanel(text, false, null);

                if (text) {
                    safeSendMessage({
                        type: 'ADD_HISTORY',
                        text: text,
                        url: window.location.href,
                        title: document.title,
                    });
                }
                return;
            }

            // If offscreen returned an error or is unavailable, fall back to in-page engine
            const bgErrMsg = (chrome.runtime.lastError && chrome.runtime.lastError.message) || (response && response.error);
            console.warn('[Selectex] Background OCR error, attempting in-page fallback:', bgErrMsg);
            runInPageOcrFallback(imageDataUrl, bgErrMsg, ocrLanguage, codeMode);
        });
    }

    async function runInPageOcrFallback(imageDataUrl, initialError, ocrLanguage, codeMode) {
        const engine = window.selectexOcrEngine || (typeof OcrEngine !== 'undefined' ? new OcrEngine() : null);

        if (!engine) {
            isExtracting = false;
            showExtractionPanel(null, false, 'OCR Error: ' + (initialError || 'Engine not initialized.'));
            return;
        }

        try {
            engine._progressCallback = function (progressInfo) {
                if (panel) {
                    const spinnerLabel = panel.querySelector('.selectex-progress span');
                    if (spinnerLabel && progressInfo) {
                        const status = progressInfo.status || 'Extracting';
                        const pct = progressInfo.progress !== undefined ? Math.round(progressInfo.progress * 100) : 0;
                        spinnerLabel.textContent = status + (pct > 0 ? ' (' + pct + '%)' : '...');
                    }
                }
            };

            const result = await engine.recognize(imageDataUrl, null, ocrLanguage || 'eng', codeMode !== false);
            const text = (result && result.text) ? result.text.trim() : '';

            isExtracting = false;
            showExtractionPanel(text, false, null);

            if (text) {
                chrome.runtime.sendMessage({
                    type: 'ADD_HISTORY',
                    text: text,
                    url: window.location.href,
                    title: document.title,
                });
            }
        } catch (err) {
            isExtracting = false;
            console.error('[Selectex] In-page OCR extraction error:', err);
            const errMsg = (err && (err.message || err.toString())) || initialError || 'Failed to extract text.';
            showExtractionPanel(null, false, 'OCR Error: ' + errMsg);
        }
    }

    // ------------------------------------------------------------------ //
    // Extraction panel
    // ------------------------------------------------------------------ //

    function showExtractionPanel(text, loading, errorMsg) {
        if (!panel) {
            panel = buildPanel();
            document.body.appendChild(panel);
        }

        const spinner = panel.querySelector('.selectex-progress');
        const textarea = panel.querySelector('.selectex-panel-textarea');
        const errorEl = panel.querySelector('.selectex-panel-error');
        const actionsRow = panel.querySelector('.selectex-panel-actions');

        if (loading) {
            spinner.style.display = 'flex';
            textarea.style.display = 'none';
            errorEl.style.display = 'none';
            actionsRow.style.display = 'none';
            panel.style.display = 'flex';
            return;
        }

        spinner.style.display = 'none';

        if (errorMsg) {
            errorEl.textContent = errorMsg;
            errorEl.style.display = 'block';
            textarea.style.display = 'none';
            actionsRow.style.display = 'none';
        } else {
            errorEl.style.display = 'none';
            textarea.value = text || '';
            textarea.style.display = 'block';
            actionsRow.style.display = 'flex';
        }

        panel.style.display = 'flex';
    }

    function buildPanel() {
        const p = document.createElement('div');
        p.className = 'selectex-panel';

        // Header
        const header = document.createElement('div');
        header.className = 'selectex-panel-header';

        const title = document.createElement('span');
        title.className = 'selectex-panel-title';
        title.textContent = 'Extracted Text';

        const closeBtn = document.createElement('button');
        closeBtn.className = 'selectex-panel-close';
        closeBtn.textContent = 'X';
        closeBtn.setAttribute('aria-label', 'Close panel');
        closeBtn.addEventListener('click', closePanel);

        header.appendChild(title);
        header.appendChild(closeBtn);

        // Spinner
        const spinner = document.createElement('div');
        spinner.className = 'selectex-progress';
        spinner.style.display = 'none';
        const spinnerInner = document.createElement('div');
        spinnerInner.className = 'selectex-spinner';
        const spinnerLabel = document.createElement('span');
        spinnerLabel.textContent = 'Extracting text...';
        spinner.appendChild(spinnerInner);
        spinner.appendChild(spinnerLabel);

        // Error
        const errorEl = document.createElement('div');
        errorEl.className = 'selectex-panel-error';
        errorEl.style.display = 'none';

        // Textarea
        const textarea = document.createElement('textarea');
        textarea.className = 'selectex-panel-textarea';
        textarea.setAttribute('aria-label', 'Extracted text');
        textarea.setAttribute('spellcheck', 'false');
        textarea.style.display = 'none';

        // Actions
        const actionsRow = document.createElement('div');
        actionsRow.className = 'selectex-panel-actions';
        actionsRow.style.display = 'none';

        const copyBtn = createActionButton('Copy All', () => {
            copyToClipboard(textarea.value);
        });
        const selectAllBtn = createActionButton('Select All', () => {
            textarea.focus();
            textarea.select();
        });
        const clearBtn = createActionButton('Clear', () => {
            textarea.value = '';
        });
        const retryBtn = createActionButton('Retry', () => {
            if (currentVideoEl) {
                closePanel();
                activateExtraction(currentVideoEl);
            }
        });

        actionsRow.appendChild(copyBtn);
        actionsRow.appendChild(selectAllBtn);
        actionsRow.appendChild(clearBtn);
        actionsRow.appendChild(retryBtn);

        p.appendChild(header);
        p.appendChild(spinner);
        p.appendChild(errorEl);
        p.appendChild(textarea);
        p.appendChild(actionsRow);

        // Keyboard close
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && panel && panel.style.display !== 'none') {
                closePanel();
            }
        });

        return p;
    }

    function createActionButton(label, onClick) {
        const btn = document.createElement('button');
        btn.className = 'selectex-action-btn';
        btn.textContent = label;
        btn.addEventListener('click', onClick);
        return btn;
    }

    function closePanel() {
        if (panel) {
            panel.style.display = 'none';
        }
        isExtracting = false;
    }

    // ------------------------------------------------------------------ //
    // Clipboard
    // ------------------------------------------------------------------ //

    function copyToClipboard(text) {
        if (!text) return;
        navigator.clipboard.writeText(text).then(() => {
            showToast('Copied to clipboard.');
        }).catch(() => {
            // Fallback for contexts where clipboard API is unavailable
            const ta = document.createElement('textarea');
            ta.value = text;
            ta.style.position = 'fixed';
            ta.style.left = '-9999px';
            document.body.appendChild(ta);
            ta.select();
            document.execCommand('copy');
            document.body.removeChild(ta);
            showToast('Copied to clipboard.');
        });
    }

    // ------------------------------------------------------------------ //
    // Toast
    // ------------------------------------------------------------------ //

    function showToast(message, duration) {
        duration = duration || 3000;

        let toast = document.getElementById('selectex-toast');
        if (!toast) {
            toast = document.createElement('div');
            toast.id = 'selectex-toast';
            toast.className = 'selectex-toast';
            document.body.appendChild(toast);
        }

        toast.textContent = message;
        toast.classList.add('selectex-toast--visible');

        if (toastTimeout) clearTimeout(toastTimeout);
        toastTimeout = setTimeout(() => {
            toast.classList.remove('selectex-toast--visible');
        }, duration);
    }
})();
