// offscreen.js
// Runs local Tesseract OCR inside the extension's privileged origin.
// Immune to host webpage Content Security Policies (CSP).

(function () {
    'use strict';

    let ocrEngineInstance = null;

    function getEngine() {
        if (!ocrEngineInstance) {
            ocrEngineInstance = window.selectexOcrEngine || new window.OcrEngine();
        }
        return ocrEngineInstance;
    }

    chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
        if (!message || message.target !== 'offscreen' || message.type !== 'RUN_OCR_OFFSCREEN') {
            return false;
        }

        const imageDataUrl = message.imageDataUrl;
        if (!imageDataUrl) {
            sendResponse({ success: false, error: 'No image data provided.' });
            return false;
        }

        (async () => {
            try {
                const engine = getEngine();
                const lang = message.ocrLanguage || 'eng';
                const codeMode = message.codeMode !== false;
                const result = await engine.recognize(imageDataUrl, null, lang, codeMode);

                const text = (result && result.text) ? result.text.trim() : '';
                sendResponse({
                    success: true,
                    text: text,
                    confidence: result ? result.confidence : 0
                });
            } catch (err) {
                console.error('[Selectex Offscreen] Recognition error:', err);
                const errMsg = (err && (err.message || err.toString())) || 'OCR recognition failed in offscreen document.';
                sendResponse({
                    success: false,
                    error: errMsg
                });
            }
        })();

        return true; // Keep message channel open for async response
    });
})();
