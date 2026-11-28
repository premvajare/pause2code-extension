'use strict';

(function () {
  var saveTimer = null;
  var currentSettings = null;

  function applyTheme(theme) {
    var resolved = theme;
    if (theme === 'system') {
      resolved = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }
    document.body.setAttribute('data-theme', resolved);
  }

  function populateForm(settings) {
    currentSettings = settings;

    document.getElementById('settingEnabled').checked = !!settings.enabled;
    document.getElementById('settingShowButton').checked = !!settings.showButton;
    document.getElementById('settingShortcut').checked = !!settings.shortcutEnabled;
    document.getElementById('settingLanguage').value = settings.ocrLanguage || 'eng';
    document.getElementById('settingCodeMode').checked = settings.codeMode !== false;
    document.getElementById('settingTheme').value = settings.theme || 'dark';

    var preprocessing = settings.preprocessing || {};
    document.getElementById('settingGrayscale').checked = !!preprocessing.grayscale;
    document.getElementById('settingContrast').checked = !!preprocessing.contrast;
    document.getElementById('settingThreshold').checked = !!preprocessing.threshold;

    var scale = String(preprocessing.scale || 2);
    var radios = document.querySelectorAll('input[name="scaleFactor"]');
    radios.forEach(function (radio) {
      radio.checked = radio.value === scale;
    });

    applyTheme(settings.theme || 'dark');
  }

  function readForm() {
    var scale = 2;
    var radios = document.querySelectorAll('input[name="scaleFactor"]');
    radios.forEach(function (radio) {
      if (radio.checked) {
        scale = parseInt(radio.value, 10);
      }
    });

    return {
      enabled: document.getElementById('settingEnabled').checked,
      showButton: document.getElementById('settingShowButton').checked,
      shortcutEnabled: document.getElementById('settingShortcut').checked,
      ocrLanguage: document.getElementById('settingLanguage').value,
      codeMode: document.getElementById('settingCodeMode').checked,
      theme: document.getElementById('settingTheme').value,
      preprocessing: {
        grayscale: document.getElementById('settingGrayscale').checked,
        contrast: document.getElementById('settingContrast').checked,
        threshold: document.getElementById('settingThreshold').checked,
        scale: scale
      }
    };
  }

  function showToast() {
    var toast = document.getElementById('saveToast');
    toast.classList.add('toast--visible');
    clearTimeout(toast._hideTimer);
    toast._hideTimer = setTimeout(function () {
      toast.classList.remove('toast--visible');
    }, 2200);
  }

  function saveSettings() {
    var settings = readForm();
    currentSettings = settings;
    applyTheme(settings.theme);

    chrome.runtime.sendMessage({ type: 'SAVE_SETTINGS', settings: settings }, function () {
      showToast();
    });
  }

  function scheduleSave() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveSettings, 300);
  }

  function attachListeners() {
    var container = document.querySelector('.settings-container');
    if (!container) return;

    container.addEventListener('change', function (event) {
      scheduleSave();
    });
  }

  function attachClearHistory() {
    var btn = document.getElementById('clearHistoryBtn');
    if (!btn) return;

    btn.addEventListener('click', function () {
      var confirmed = window.confirm('Delete all extraction history? This action cannot be undone.');
      if (!confirmed) return;

      chrome.runtime.sendMessage({ type: 'CLEAR_HISTORY' }, function () {
        showToast();
      });
    });
  }

  function loadSettings() {
    chrome.runtime.sendMessage({ type: 'GET_SETTINGS' }, function (response) {
      var settings = (response && response.settings) ? response.settings : {
        enabled: true,
        showButton: true,
        shortcutEnabled: true,
        ocrLanguage: 'eng',
        theme: 'dark',
        preprocessing: {
          grayscale: true,
          contrast: true,
          threshold: false,
          scale: 2
        }
      };
      populateForm(settings);
    });
  }

  document.addEventListener('DOMContentLoaded', function () {
    loadSettings();
    attachListeners();
    attachClearHistory();

    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', function () {
      var currentTheme = document.getElementById('settingTheme').value;
      if (currentTheme === 'system') {
        applyTheme('system');
      }
    });
  });
}());
