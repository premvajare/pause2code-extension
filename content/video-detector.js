// video-detector.js
// Detects video elements on the page and attaches floating extract buttons.

(function () {
    'use strict';

    class VideoDetector {
        constructor() {
            this._videoMap = new Map();      // video element -> { button, index, hovered }
            this._counter = 0;
            this._observer = null;
            this._boundOnScroll = this._repositionAll.bind(this);
            this._boundOnResize = this._repositionAll.bind(this);
        }

        // ------------------------------------------------------------------ //
        // Public API
        // ------------------------------------------------------------------ //

        start() {
            if (this._observer) return;

            this._observer = new MutationObserver((mutations) => {
                for (const mutation of mutations) {
                    for (const node of mutation.addedNodes) {
                        if (node.nodeType !== Node.ELEMENT_NODE) continue;
                        if (node.tagName === 'VIDEO') {
                            this.onVideoFound(node);
                        }
                        const videos = node.querySelectorAll('video');
                        videos.forEach((v) => this.onVideoFound(v));
                    }
                    for (const node of mutation.removedNodes) {
                        if (node.nodeType !== Node.ELEMENT_NODE) continue;
                        if (node.tagName === 'VIDEO') {
                            this.onVideoLost(node);
                        }
                        const videos = node.querySelectorAll('video');
                        videos.forEach((v) => this.onVideoLost(v));
                    }
                }
            });

            this._observer.observe(document.documentElement, {
                childList: true,
                subtree: true,
            });

            window.addEventListener('scroll', this._boundOnScroll, { passive: true });
            window.addEventListener('resize', this._boundOnResize, { passive: true });

            this.scanForVideos();
        }

        stop() {
            if (this._observer) {
                this._observer.disconnect();
                this._observer = null;
            }
            window.removeEventListener('scroll', this._boundOnScroll);
            window.removeEventListener('resize', this._boundOnResize);

            for (const [videoEl, entry] of this._videoMap) {
                if (entry._listeners) {
                    videoEl.removeEventListener('mouseenter', entry._listeners.onMouseEnter);
                    videoEl.removeEventListener('mouseleave', entry._listeners.onMouseLeave);
                    videoEl.removeEventListener('pause', entry._listeners.onPausePlay);
                    videoEl.removeEventListener('play', entry._listeners.onPausePlay);
                    videoEl.removeEventListener('loadedmetadata', entry._listeners.onMetadataOrResize);

                    if (entry._listeners.resizeObserver) {
                        entry._listeners.resizeObserver.disconnect();
                    }

                    if (entry._listeners.playerContainer) {
                        entry._listeners.playerContainer.removeEventListener('mouseenter', entry._listeners.onMouseEnter);
                        entry._listeners.playerContainer.removeEventListener('mouseleave', entry._listeners.onMouseLeave);
                    }
                }
                this._removeButton(entry.button);
            }
            this._videoMap.clear();

            // Clean up any orphaned extract buttons in the DOM
            document.querySelectorAll('.selectex-btn').forEach((el) => {
                if (el.parentNode) el.parentNode.removeChild(el);
            });
        }

        scanForVideos() {
            const videos = document.querySelectorAll('video');
            videos.forEach((v) => this.onVideoFound(v));
        }

        onVideoFound(videoEl) {
            if (this._videoMap.has(videoEl)) return;

            const index = this._counter++;
            const button = this._createExtractButton(videoEl, index);
            const entry = { button, index, hovered: false };
            this._videoMap.set(videoEl, entry);

            const onMouseEnter = () => {
                entry.hovered = true;
                this._updateButtonVisibility(videoEl, entry);
            };
            const onMouseLeave = () => {
                entry.hovered = false;
                this._updateButtonVisibility(videoEl, entry);
            };
            const onPausePlay = () => {
                this._positionButton(videoEl, button);
                this._updateButtonVisibility(videoEl, entry);
            };
            const onMetadataOrResize = () => {
                this._positionButton(videoEl, button);
                this._updateButtonVisibility(videoEl, entry);
            };

            videoEl.addEventListener('mouseenter', onMouseEnter);
            videoEl.addEventListener('mouseleave', onMouseLeave);
            videoEl.addEventListener('pause', onPausePlay);
            videoEl.addEventListener('play', onPausePlay);
            videoEl.addEventListener('loadedmetadata', onMetadataOrResize);

            let resizeObserver = null;
            if (typeof ResizeObserver !== 'undefined') {
                resizeObserver = new ResizeObserver(onMetadataOrResize);
                resizeObserver.observe(videoEl);
            }

            // Also attach hover to player container (e.g. YouTube's .html5-video-player)
            // because controls or overlays often sit above the <video> element.
            const playerContainer = videoEl.closest('.html5-video-player') || videoEl.parentElement;
            if (playerContainer && playerContainer !== document.body) {
                playerContainer.addEventListener('mouseenter', onMouseEnter);
                playerContainer.addEventListener('mouseleave', onMouseLeave);
            }

            // Store listeners for cleanup
            entry._listeners = { onMouseEnter, onMouseLeave, onPausePlay, onMetadataOrResize, playerContainer, resizeObserver };

            // Position and show/hide
            this._positionButton(videoEl, button);
            this._updateButtonVisibility(videoEl, entry);

            document.body.appendChild(button);
        }

        onVideoLost(videoEl) {
            if (!this._videoMap.has(videoEl)) return;
            const entry = this._videoMap.get(videoEl);

            if (entry._listeners) {
                videoEl.removeEventListener('mouseenter', entry._listeners.onMouseEnter);
                videoEl.removeEventListener('mouseleave', entry._listeners.onMouseLeave);
                videoEl.removeEventListener('pause', entry._listeners.onPausePlay);
                videoEl.removeEventListener('play', entry._listeners.onPausePlay);
                videoEl.removeEventListener('loadedmetadata', entry._listeners.onMetadataOrResize);

                if (entry._listeners.resizeObserver) {
                    entry._listeners.resizeObserver.disconnect();
                }

                if (entry._listeners.playerContainer) {
                    entry._listeners.playerContainer.removeEventListener('mouseenter', entry._listeners.onMouseEnter);
                    entry._listeners.playerContainer.removeEventListener('mouseleave', entry._listeners.onMouseLeave);
                }
            }

            this._removeButton(entry.button);
            this._videoMap.delete(videoEl);
        }

        // ------------------------------------------------------------------ //
        // Private helpers
        // ------------------------------------------------------------------ //

        _createExtractButton(videoEl, index) {
            const btn = document.createElement('div');
            btn.id = 'selectex-btn-' + index;
            btn.className = 'selectex-btn';
            btn.textContent = 'Extract Text';
            btn.setAttribute('role', 'button');
            btn.setAttribute('tabindex', '0');

            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                e.preventDefault();
                const event = new CustomEvent('selectex:activate', {
                    bubbles: true,
                    detail: { videoEl },
                });
                document.dispatchEvent(event);
            });

            btn.addEventListener('keydown', (e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                    e.stopPropagation();
                    e.preventDefault();
                    const event = new CustomEvent('selectex:activate', {
                        bubbles: true,
                        detail: { videoEl },
                    });
                    document.dispatchEvent(event);
                }
            });

            // Keep button visible when hovering the button itself
            btn.addEventListener('mouseenter', () => {
                if (this._videoMap.has(videoEl)) {
                    this._videoMap.get(videoEl).hovered = true;
                    this._updateButtonVisibility(videoEl, this._videoMap.get(videoEl));
                }
            });
            btn.addEventListener('mouseleave', () => {
                if (this._videoMap.has(videoEl)) {
                    this._videoMap.get(videoEl).hovered = false;
                    this._updateButtonVisibility(videoEl, this._videoMap.get(videoEl));
                }
            });

            return btn;
        }

        _positionButton(videoEl, button) {
            const rect = videoEl.getBoundingClientRect();
            if (rect.width < 50 || rect.height < 50) {
                button.style.display = 'none';
                return;
            }

            const scrollX = window.scrollX || window.pageXOffset;
            const scrollY = window.scrollY || window.pageYOffset;

            // Position at the top-left of the video with clean padding.
            // This prevents overlapping with player seekbars and control buttons.
            const left = rect.left + scrollX + 14;
            const top = rect.top + scrollY + 14;

            button.style.left = left + 'px';
            button.style.top = top + 'px';
            button.style.position = 'absolute';
        }

        _updateButtonVisibility(videoEl, entry) {
            const rect = videoEl.getBoundingClientRect();
            const isVisibleSize = rect.width >= 50 && rect.height >= 50;
            const show = isVisibleSize && (videoEl.paused || entry.hovered);
            entry.button.style.display = show ? 'inline-flex' : 'none';
        }

        _repositionAll() {
            for (const [videoEl, entry] of this._videoMap) {
                this._positionButton(videoEl, entry.button);
            }
        }

        _removeButton(button) {
            if (button && button.parentNode) {
                button.parentNode.removeChild(button);
            }
        }
    }

    // Expose globally for content.js
    window.SelectexVideoDetector = VideoDetector;
})();
