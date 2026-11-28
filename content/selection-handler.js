// selection-handler.js
// Provides a rubber-band selection UI drawn over a full-screen overlay.

(function () {
    'use strict';

    class SelectionHandler {
        constructor(container) {
            this._container = container;
            this._selectionEl = null;
            this._onComplete = null;
            this._startX = 0;
            this._startY = 0;
            this._active = false;

            this._boundMouseDown = this._onMouseDown.bind(this);
            this._boundMouseMove = this._onMouseMove.bind(this);
            this._boundMouseUp = this._onMouseUp.bind(this);
            this._boundKeyDown = this._onKeyDown.bind(this);
        }

        // ------------------------------------------------------------------ //
        // Public API
        // ------------------------------------------------------------------ //

        startSelection(onComplete) {
            this._onComplete = onComplete;
            this._active = false;

            // Create selection rect element
            this._selectionEl = document.createElement('div');
            this._selectionEl.className = 'selectex-selection';
            this._container.appendChild(this._selectionEl);

            this._container.addEventListener('mousedown', this._boundMouseDown);
            document.addEventListener('keydown', this._boundKeyDown);

            this._container.style.display = 'block';
        }

        cancel() {
            this._cleanup();
        }

        // ------------------------------------------------------------------ //
        // Private event handlers
        // ------------------------------------------------------------------ //

        _onMouseDown(e) {
            if (e.button !== 0) return;
            e.preventDefault();

            this._active = true;
            const rect = this._container.getBoundingClientRect();
            this._startX = e.clientX - rect.left;
            this._startY = e.clientY - rect.top;

            this._updateSelectionRect(this._startX, this._startY, 0, 0);
            this._selectionEl.style.display = 'block';

            this._container.addEventListener('mousemove', this._boundMouseMove);
            this._container.addEventListener('mouseup', this._boundMouseUp);
        }

        _onMouseMove(e) {
            if (!this._active) return;
            e.preventDefault();

            const rect = this._container.getBoundingClientRect();
            const currentX = e.clientX - rect.left;
            const currentY = e.clientY - rect.top;

            const x = Math.min(currentX, this._startX);
            const y = Math.min(currentY, this._startY);
            const w = Math.abs(currentX - this._startX);
            const h = Math.abs(currentY - this._startY);

            this._updateSelectionRect(x, y, w, h);
        }

        _onMouseUp(e) {
            if (!this._active) return;
            e.preventDefault();
            this._active = false;

            this._container.removeEventListener('mousemove', this._boundMouseMove);
            this._container.removeEventListener('mouseup', this._boundMouseUp);

            const rect = this._container.getBoundingClientRect();
            const currentX = e.clientX - rect.left;
            const currentY = e.clientY - rect.top;

            const x = Math.min(currentX, this._startX);
            const y = Math.min(currentY, this._startY);
            const w = Math.abs(currentX - this._startX);
            const h = Math.abs(currentY - this._startY);

            const containerW = rect.width;
            const containerH = rect.height;

            // Require a minimum drag size to count as intentional
            if (w < 10 || h < 10) {
                this._selectionEl.style.display = 'none';
                return;
            }

            const result = {
                x: x / containerW,
                y: y / containerH,
                width: w / containerW,
                height: h / containerH,
            };

            this._cleanup();

            if (typeof this._onComplete === 'function') {
                this._onComplete(result);
            }
        }

        _onKeyDown(e) {
            if (e.key === 'Escape') {
                this._cleanup();
                if (typeof this._onComplete === 'function') {
                    this._onComplete(null);
                }
            }
        }

        // ------------------------------------------------------------------ //
        // Private helpers
        // ------------------------------------------------------------------ //

        _updateSelectionRect(x, y, w, h) {
            const el = this._selectionEl;
            el.style.left = x + 'px';
            el.style.top = y + 'px';
            el.style.width = w + 'px';
            el.style.height = h + 'px';
        }

        _cleanup() {
            this._active = false;
            this._container.removeEventListener('mousedown', this._boundMouseDown);
            this._container.removeEventListener('mousemove', this._boundMouseMove);
            this._container.removeEventListener('mouseup', this._boundMouseUp);
            document.removeEventListener('keydown', this._boundKeyDown);

            if (this._selectionEl && this._selectionEl.parentNode) {
                this._selectionEl.parentNode.removeChild(this._selectionEl);
                this._selectionEl = null;
            }

            this._container.style.display = 'none';
        }
    }

    // Expose globally for content.js
    window.SelectexSelectionHandler = SelectionHandler;
})();
