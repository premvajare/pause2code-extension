document.addEventListener('DOMContentLoaded', function () {
  var toggleInput = document.getElementById('toggle-enabled');
  var statusDot = document.getElementById('status-dot');
  var statToday = document.getElementById('stat-today');
  var statTotal = document.getElementById('stat-total');
  var versionText = document.getElementById('version-text');

  var manifest = chrome.runtime.getManifest();
  if (manifest && manifest.version) {
    versionText.textContent = 'v' + manifest.version;
  }

  function applyTheme(theme) {
    if (theme === 'light') {
      document.body.setAttribute('data-theme', 'light');
    } else {
      document.body.removeAttribute('data-theme');
    }
  }

  function applyToggleState(enabled) {
    toggleInput.checked = !!enabled;
    if (enabled) {
      statusDot.classList.add('active');
    } else {
      statusDot.classList.remove('active');
    }
  }

  function loadSettings() {
    try {
      chrome.runtime.sendMessage({ type: 'GET_SETTINGS' }, function (response) {
        if (chrome.runtime.lastError) {
          return;
        }
        if (response && response.settings) {
          applyTheme(response.settings.theme);
          applyToggleState(response.settings.enabled);
        }
      });
    } catch (err) {
      // background not available, use defaults silently
    }
  }

  function loadStats() {
    try {
      chrome.runtime.sendMessage({ type: 'GET_STATS' }, function (response) {
        if (chrome.runtime.lastError) {
          return;
        }
        if (response) {
          statToday.textContent = String(response.todayCount || 0);
          statTotal.textContent = String(response.totalCount || 0);
        }
      });
    } catch (err) {
      // background not available, leave default zeros
    }
  }

  function saveSettings(enabled) {
    try {
      // Send a partial update; the background merges it with existing settings.
      chrome.runtime.sendMessage({ type: 'SAVE_SETTINGS', payload: { enabled: enabled } }, function () {
        if (chrome.runtime.lastError) {
          return;
        }
      });
    } catch (err) {
      // background not available
    }
  }

  loadSettings();
  loadStats();

  toggleInput.addEventListener('change', function () {
    var enabled = toggleInput.checked;
    applyToggleState(enabled);
    saveSettings(enabled);
  });

  document.getElementById('btn-gear').addEventListener('click', function () {
    try {
      chrome.runtime.openOptionsPage();
    } catch (err) {
      // options page not registered
    }
  });

  document.getElementById('btn-settings').addEventListener('click', function () {
    try {
      chrome.runtime.openOptionsPage();
    } catch (err) {
      // options page not registered
    }
  });

  document.getElementById('btn-history').addEventListener('click', function () {
    try {
      chrome.tabs.create({ url: chrome.runtime.getURL('history/history.html') });
    } catch (err) {
      // tabs API not available
    }
  });
});
