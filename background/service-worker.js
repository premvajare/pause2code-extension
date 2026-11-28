/**
 * Selectex - Background Service Worker
 *
 * Handles extension lifecycle events, message routing between content scripts
 * and the popup, context menu setup, keyboard command forwarding, and all
 * chrome.storage read/write operations.
 */

// ---------------------------------------------------------------------------
// Default settings applied on first install
// ---------------------------------------------------------------------------

const DEFAULT_SETTINGS = {
  enabled: true,
  showButton: true,
  shortcutEnabled: true,
  ocrLanguage: 'eng',
  codeMode: true,
  theme: 'dark',
  preprocessing: {
    grayscale: true,
    contrast: true,
    threshold: false,
    scale: 2
  }
};

// Maximum number of history entries to retain
const MAX_HISTORY = 50;

// Storage key used for the extraction history array
const HISTORY_KEY = 'extraction_history';

// ---------------------------------------------------------------------------
// Install handler - seed default settings and create context menu
// ---------------------------------------------------------------------------

chrome.runtime.onInstalled.addListener(async (details) => {
  try {
    if (details.reason === 'install') {
      await chrome.storage.sync.set({ settings: DEFAULT_SETTINGS });
    }

    // Remove any previously registered context menus to avoid duplicates
    await chrome.contextMenus.removeAll();

    chrome.contextMenus.create({
      id: 'selectex-extract',
      title: 'Extract Text from Video',
      contexts: ['page']
    });
  } catch (error) {
    console.error('[Selectex] onInstalled error:', error);
  }
});

// ---------------------------------------------------------------------------
// Helper: retrieve settings from storage
// ---------------------------------------------------------------------------

async function getSettings() {
  const result = await chrome.storage.sync.get('settings');
  return result.settings || DEFAULT_SETTINGS;
}

// ---------------------------------------------------------------------------
// Helper: retrieve extraction history from local storage
// ---------------------------------------------------------------------------

async function getHistory() {
  const result = await chrome.storage.local.get(HISTORY_KEY);
  return result[HISTORY_KEY] || [];
}

// ---------------------------------------------------------------------------
// Helper: persist extraction history to local storage
// ---------------------------------------------------------------------------

async function saveHistory(history) {
  await chrome.storage.local.set({ [HISTORY_KEY]: history });
}

// ---------------------------------------------------------------------------
// Message handler - routes messages sent by content scripts and popup
// ---------------------------------------------------------------------------

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  // All handlers are async; returning true keeps the message channel open
  // so sendResponse can be called after the awaited work completes.
  handleMessage(message, sender)
    .then((data) => {
      // Send the data payload directly so callers can read fields without
      // unwrapping a wrapper object. The switch below sets the shape per type.
      sendResponse(data);
    })
    .catch((error) => {
      console.error('[Selectex] Message handler error:', error);
      sendResponse({ error: error.message });
    });

  return true; // Keep the channel open for async sendResponse
});

let creatingOffscreenPromise = null;

async function ensureOffscreenDocument() {
  const offscreenUrl = 'ocr/offscreen.html';

  if ('getContexts' in chrome.runtime) {
    const contexts = await chrome.runtime.getContexts({
      contextTypes: ['OFFSCREEN_DOCUMENT'],
      documentUrls: [chrome.runtime.getURL(offscreenUrl)]
    });
    if (contexts.length > 0) return;
  }

  if (creatingOffscreenPromise) {
    await creatingOffscreenPromise;
    return;
  }

  creatingOffscreenPromise = (async () => {
    try {
      await chrome.offscreen.createDocument({
        url: offscreenUrl,
        reasons: ['WORKERS', 'BLOBS'],
        justification: 'Run local Tesseract OCR without host page CSP interference'
      });
    } catch (err) {
      if (!err.message || !err.message.includes('Only a single offscreen document')) {
        throw err;
      }
    } finally {
      creatingOffscreenPromise = null;
    }
  })();

  await creatingOffscreenPromise;
}

/**
 * Dispatches a message to the appropriate handler and returns its result.
 *
 * @param {object} message - The incoming message object (must have a .type).
 * @param {chrome.runtime.MessageSender} sender - Sender metadata.
 * @returns {Promise<any>} Resolved value is forwarded to the caller.
 */
async function handleMessage(message, sender) {
  switch (message.type) {

    // Return the current settings object
    // Callers read: response.settings
    case 'GET_SETTINGS': {
      const settings = await getSettings();
      return { settings };
    }

    // Persist a new settings object supplied by the caller.
    // Callers send either: { settings } or { payload } for partial updates.
    case 'SAVE_SETTINGS': {
      let incoming = message.settings || message.payload || {};
      const existing = await getSettings();
      // Merge partial updates (e.g. just { enabled: false }) with existing settings
      const merged = Object.assign({}, existing, incoming);
      await chrome.storage.sync.set({ settings: merged });

      // Broadcast updated settings to all open tabs so content scripts react immediately
      try {
        const tabs = await chrome.tabs.query({});
        for (const tab of tabs) {
          if (tab.id) {
            chrome.tabs.sendMessage(tab.id, { type: 'SETTINGS_UPDATED', settings: merged }).catch(() => {});
          }
        }
      } catch (e) {
        // Ignore tab broadcast errors
      }

      return { settings: merged };
    }

    // Return the full extraction history array
    case 'GET_HISTORY': {
      const history = await getHistory();
      return { history };
    }

    // Add a new extraction entry; trims the list to MAX_HISTORY
    case 'ADD_HISTORY': {
      const history = await getHistory();

      const entry = {
        id: Date.now(),
        text: message.text,
        url: message.url,
        title: message.title,
        timestamp: new Date().toISOString()
      };

      // Insert newest entry at the front, then trim overflow
      history.unshift(entry);
      if (history.length > MAX_HISTORY) {
        history.splice(MAX_HISTORY);
      }

      await saveHistory(history);
      return entry;
    }

    // Remove a single history entry by its numeric id
    case 'DELETE_HISTORY': {
      const history = await getHistory();
      const updated = history.filter((entry) => entry.id !== message.id);
      await saveHistory(updated);
      return true;
    }

    // Wipe the entire extraction history
    case 'CLEAR_HISTORY': {
      await saveHistory([]);
      return true;
    }

    // Return aggregate statistics derived from the history array.
    // Callers read: response.todayCount, response.totalCount
    case 'GET_STATS': {
      const history = await getHistory();
      const todayStart = new Date();
      todayStart.setHours(0, 0, 0, 0);

      const todayCount = history.filter((entry) => {
        return new Date(entry.timestamp) >= todayStart;
      }).length;

      return {
        todayCount,
        totalCount: history.length
      };
    }

    // Forward a tab-capture request; content scripts cannot call captureVisibleTab.
    // Caller reads: response.dataUrl
    case 'CAPTURE_TAB': {
      const windowId = (sender && sender.tab && sender.tab.windowId !== undefined)
        ? sender.tab.windowId
        : null;
      const dataUrl = await chrome.tabs.captureVisibleTab(windowId, {
        format: 'png'
      });
      return { dataUrl };
    }

    // Execute OCR via offscreen document in the extension's privileged origin
    case 'RUN_OCR': {
      await ensureOffscreenDocument();
      const response = await chrome.runtime.sendMessage({
        type: 'RUN_OCR_OFFSCREEN',
        target: 'offscreen',
        imageDataUrl: message.imageDataUrl,
        ocrLanguage: message.ocrLanguage || 'eng',
        codeMode: message.codeMode !== false
      });
      return response;
    }

    default:
      throw new Error(`[Selectex] Unknown message type: ${message.type}`);
  }
}

// ---------------------------------------------------------------------------
// Helper: Send message to content script with auto-injection fallback
// ---------------------------------------------------------------------------

async function sendMessageWithAutoInject(tabId, message) {
  try {
    return await chrome.tabs.sendMessage(tabId, message);
  } catch (error) {
    if (error.message && error.message.includes('Receiving end does not exist')) {
      try {
        await chrome.scripting.insertCSS({
          target: { tabId: tabId },
          files: ['content/content.css']
        });
        await chrome.scripting.executeScript({
          target: { tabId: tabId },
          files: [
            'ocr/tesseract.min.js',
            'ocr/image-processor.js',
            'ocr/ocr-engine.js',
            'content/video-detector.js',
            'content/selection-handler.js',
            'content/content.js'
          ]
        });
        await new Promise((resolve) => setTimeout(resolve, 150));
        return await chrome.tabs.sendMessage(tabId, message);
      } catch (injectError) {
        console.warn('[Selectex] Cannot inject script into tab (may be internal page):', injectError.message);
        return;
      }
    }
    throw error;
  }
}

// ---------------------------------------------------------------------------
// Keyboard command handler
// ---------------------------------------------------------------------------

chrome.commands.onCommand.addListener(async (command) => {
  if (command !== 'activate-extraction') {
    return;
  }

  try {
    const settings = await getSettings();
    if (!settings.enabled || settings.shortcutEnabled === false) {
      return;
    }

    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab || !tab.id) {
      return;
    }

    await sendMessageWithAutoInject(tab.id, { type: 'ACTIVATE_EXTRACTION' });
  } catch (error) {
    console.error('[Selectex] Command handler error:', error);
  }
});

// ---------------------------------------------------------------------------
// Context menu click handler
// ---------------------------------------------------------------------------

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId !== 'selectex-extract') {
    return;
  }

  try {
    if (!tab || !tab.id) {
      return;
    }

    await sendMessageWithAutoInject(tab.id, { type: 'ACTIVATE_EXTRACTION' });
  } catch (error) {
    console.error('[Selectex] Context menu handler error:', error);
  }
});
