// image-processor.js
// Handles image preprocessing to improve OCR accuracy.
// Applies scaling, grayscale, contrast, brightness, and optional thresholding.

(function (global) {
    'use strict';

    class ImageProcessor {

        /**
         * Load an Image element from a data URL.
         * @param {string} dataUrl
         * @returns {Promise<HTMLImageElement>}
         */
        _loadImage(dataUrl) {
            return new Promise((resolve, reject) => {
                const img = new Image();
                img.onload = () => resolve(img);
                img.onerror = (err) => reject(new Error('Failed to load image: ' + err));
                img.src = dataUrl;
            });
        }

        /**
         * Clamp a numeric value between 0 and 255.
         * @param {number} value
         * @returns {number}
         */
        _clamp(value) {
            return Math.max(0, Math.min(255, Math.round(value)));
        }

        /**
         * Process an image data URL for optimal OCR results.
         *
         * @param {string} imageDataUrl - The source image as a data URL.
         * @param {Object} [options]
         * @param {boolean} [options.grayscale=true]      - Convert to grayscale.
         * @param {number}  [options.contrast=1.5]        - Contrast multiplier.
         * @param {number}  [options.brightness=1.0]      - Brightness multiplier.
         * @param {boolean} [options.threshold=false]     - Apply binary threshold.
         * @param {number}  [options.thresholdValue=128]  - Threshold cutoff (0-255).
         * @param {number}  [options.scale=2]             - Upscale factor for better OCR.
         * @returns {Promise<{canvas: HTMLCanvasElement, dataUrl: string}>}
         */
        async process(imageDataUrl, options = {}) {
            const {
                grayscale = true,
                contrast = 1.5,
                brightness = 1.0,
                threshold = false,
                thresholdValue = 128,
                scale = 2
            } = options;

            const img = await this._loadImage(imageDataUrl);

            const canvas = document.createElement('canvas');
            canvas.width = img.naturalWidth * scale;
            canvas.height = img.naturalHeight * scale;

            const ctx = canvas.getContext('2d', { willReadFrequently: true });
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

            const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
            const data = imageData.data;

            for (let i = 0; i < data.length; i += 4) {
                let r = data[i];
                let g = data[i + 1];
                let b = data[i + 2];

                // Grayscale using luminosity weights
                if (grayscale) {
                    const gray = r * 0.299 + g * 0.587 + b * 0.114;
                    r = gray;
                    g = gray;
                    b = gray;
                }

                // Contrast: scale distance from midpoint 128
                if (contrast !== 1.0) {
                    r = this._clamp((r - 128) * contrast + 128);
                    g = this._clamp((g - 128) * contrast + 128);
                    b = this._clamp((b - 128) * contrast + 128);
                }

                // Brightness: scale value
                if (brightness !== 1.0) {
                    r = this._clamp(r * brightness);
                    g = this._clamp(g * brightness);
                    b = this._clamp(b * brightness);
                }

                // Binary threshold: convert to pure black or white
                if (threshold) {
                    const lum = r * 0.299 + g * 0.587 + b * 0.114;
                    const bw = lum >= thresholdValue ? 255 : 0;
                    r = bw;
                    g = bw;
                    b = bw;
                }

                data[i]     = this._clamp(r);
                data[i + 1] = this._clamp(g);
                data[i + 2] = this._clamp(b);
                // Alpha channel (data[i + 3]) is left unchanged
            }

            ctx.putImageData(imageData, 0, 0);

            return {
                canvas,
                dataUrl: canvas.toDataURL('image/png')
            };
        }

        /**
         * Attempt to detect the region of the canvas with the most contrast.
         * Currently returns the full image bounding box (stub for future use).
         *
         * @param {HTMLCanvasElement} canvas
         * @returns {{ x: number, y: number, width: number, height: number }}
         */
        detectTextRegion(canvas) {
            // Stub: return the full canvas dimensions.
            // A future implementation could scan horizontal/vertical projections
            // to isolate text-dense regions.
            return {
                x: 0,
                y: 0,
                width: canvas.width,
                height: canvas.height
            };
        }
    }

    // Attach to window for access by content scripts and other extension pages
    global.ImageProcessor = ImageProcessor;
    global.selectexImageProcessor = global.selectexImageProcessor || new ImageProcessor();

}(typeof window !== 'undefined' ? window : this));
