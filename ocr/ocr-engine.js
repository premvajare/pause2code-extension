// ocr-engine.js
// Wraps Tesseract.js to provide a simple async OCR API for the Selectex extension.
// All processing is done locally - no external network calls are made at runtime.

(function (global) {
    'use strict';

    class OcrEngine {

        constructor() {
            this.worker = null;
            this.initialized = false;
            this.initializing = false;
            this.currentLang = null;
            this.currentCodeMode = null;

            // Store a pending promise so concurrent initialize() calls share the same init
            this._initPromise = null;
        }

        /**
         * Initialize the Tesseract worker.
         * Safe to call multiple times; re-initializes if language or mode changes.
         *
         * @param {string} [lang='eng']
         * @param {boolean} [codeMode=true]
         * @returns {Promise<void>}
         */
        async initialize(lang = 'eng', codeMode = true) {
            if (this.initialized && this.currentLang === lang && this.currentCodeMode === codeMode) {
                return;
            }

            if (this.initialized && (this.currentLang !== lang || this.currentCodeMode !== codeMode)) {
                await this.terminate();
            }

            if (this.initializing && this._initPromise) {
                return this._initPromise;
            }

            this.initializing = true;

            this._initPromise = (async () => {
                try {
                    // Tesseract.js is expected to be loaded via manifest injection
                    // (ocr/tesseract.min.js injected as a content script) before this
                    // method is called. If Tesseract is not present on window, throw
                    // a clear error rather than silently failing.
                    if (typeof Tesseract === 'undefined') {
                        throw new Error(
                            'Tesseract.js is not loaded. ' +
                            'Ensure ocr/tesseract.min.js is listed in the manifest ' +
                            'content_scripts or loaded before calling initialize().'
                        );
                    }

                    this.worker = await Tesseract.createWorker({
                        workerPath:    chrome.runtime.getURL('ocr/worker/tesseract-worker.js'),
                        langPath:      chrome.runtime.getURL('ocr/lang'),
                        corePath:      chrome.runtime.getURL('ocr/worker/tesseract-core.wasm.js'),
                        workerBlobURL: false,
                        logger:        (m) => {
                            if (this._progressCallback && typeof this._progressCallback === 'function') {
                                this._progressCallback(m);
                            }
                        },
                        errorHandler:  (err) => {
                            console.error('[Selectex] Tesseract worker error:', err);
                        }
                    });

                    await this.worker.loadLanguage(lang);
                    await this.worker.initialize(lang);

                    // Page segmentation mode 6: assume a single uniform block of text.
                    // preserve_interword_spaces keeps indentation/spacing intact.
                    // In codeMode, disable English dictionary matching so camelCase,
                    // Java/JS keywords, and symbols are not autocorrected.
                    const params = {
                        tessedit_pageseg_mode: '6',
                        preserve_interword_spaces: '1'
                    };
                    if (codeMode) {
                        params.load_system_dawg = '0';
                        params.load_freq_dawg = '0';
                    }
                    await this.worker.setParameters(params);

                    this.currentLang     = lang;
                    this.currentCodeMode = codeMode;
                    this.initialized     = true;
                    this.initializing    = false;
                } catch (err) {
                    this.initializing = false;
                    this._initPromise = null;
                    throw err;
                }
            })();

            return this._initPromise;
        }

        /**
         * Run OCR on the provided image data URL.
         *
         * @param {string} imageDataUrl - The image to process (data URL or object URL).
         * @param {Function} [progressCallback] - Optional callback receiving { progress, status }.
         * @param {string} [lang='eng'] - OCR language code.
         * @param {boolean} [codeMode=true] - Optimize OCR for programming code.
         * @returns {Promise<{ text: string, confidence: number, words: Array }>}
         */
        async recognize(imageDataUrl, progressCallback, lang = 'eng', codeMode = true) {
            if (!this.initialized || this.currentLang !== lang || this.currentCodeMode !== codeMode) {
                await this.initialize(lang, codeMode);
            }

            if (!this.worker) {
                throw new Error('Tesseract worker failed to initialize.');
            }

            const result = await this.worker.recognize(imageDataUrl);

            if (typeof progressCallback === 'function') {
                progressCallback({ progress: 1, status: 'done' });
            }

            const data = (result && result.data) ? result.data : {};
            let text = (data.text || '').trim();

            if (codeMode && text) {
                // Normalize smart quotes that OCR occasionally emits in code blocks
                text = text
                    .replace(/[\u201C\u201D]/g, '"')
                    .replace(/[\u2018\u2019]/g, "'");
            }

            return {
                text:       text,
                confidence: data.confidence || 0,
                words:      data.words || []
            };
        }

        /**
         * Terminate the Tesseract worker and reset state.
         *
         * @returns {Promise<void>}
         */
        async terminate() {
            if (this.worker) {
                await this.worker.terminate();
                this.worker = null;
            }
            this.initialized  = false;
            this.initializing = false;
            this._initPromise = null;
        }
    }

    // Singleton: reuse the same engine instance across all content script invocations
    // within the same page context to avoid re-initializing the Tesseract worker.
    global.OcrEngine          = OcrEngine;
    global.selectexOcrEngine  = global.selectexOcrEngine || new OcrEngine();

}(typeof window !== 'undefined' ? window : this));
