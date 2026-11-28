'use strict';

(function () {
  var PAGE_SIZE = 20;
  var allEntries = [];
  var filteredEntries = [];
  var displayedCount = 0;

  function formatTimestamp(isoString) {
    var d = new Date(isoString);
    if (isNaN(d.getTime())) return '';
    return d.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric'
    }) + ' at ' + d.toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true
    });
  }

  function truncateUrl(url) {
    try {
      var parsed = new URL(url);
      var display = parsed.hostname + parsed.pathname;
      if (display.length > 50) {
        display = display.slice(0, 47) + '...';
      }
      return display;
    } catch (_) {
      if (url.length > 50) return url.slice(0, 47) + '...';
      return url;
    }
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function createCard(entry) {
    var card = document.createElement('div');
    card.className = 'history-card';
    card.dataset.id = entry.id;

    var preview = entry.text.length > 200 ? entry.text.slice(0, 200) + '...' : entry.text;
    var urlDisplay = truncateUrl(entry.url || '');
    var timeDisplay = formatTimestamp(entry.timestamp);

    card.innerHTML = [
      '<div class="history-card__body">',
        '<div class="history-card__meta">',
          '<a href="' + escapeHtml(entry.url || '#') + '" target="_blank" rel="noopener noreferrer" class="history-card__url" title="' + escapeHtml(entry.url || '') + '">' + escapeHtml(urlDisplay) + '</a>',
          '<span class="history-card__time">' + escapeHtml(timeDisplay) + '</span>',
        '</div>',
        '<div class="history-card__preview history-card__preview--collapsed">' + escapeHtml(preview) + '</div>',
        '<div class="history-card__full-text">' + escapeHtml(entry.text) + '</div>',
      '</div>',
      '<div class="history-card__actions">',
        '<button class="btn-action btn-action--copy" data-action="copy">Copy</button>',
        '<button class="btn-action btn-action--delete" data-action="delete">Delete</button>',
        '<button class="btn-action btn-action--expand" data-action="expand">Show Full</button>',
      '</div>'
    ].join('');

    card.addEventListener('click', function (event) {
      var btn = event.target.closest('[data-action]');
      if (!btn) return;
      var action = btn.dataset.action;

      if (action === 'copy') {
        handleCopy(entry, btn);
      } else if (action === 'delete') {
        handleDelete(entry.id, card);
      } else if (action === 'expand') {
        handleExpand(card, btn);
      }
    });

    return card;
  }

  function handleCopy(entry, btn) {
    navigator.clipboard.writeText(entry.text).then(function () {
      var original = btn.textContent;
      btn.textContent = 'Copied!';
      btn.classList.add('copied');
      setTimeout(function () {
        btn.textContent = original;
        btn.classList.remove('copied');
      }, 1800);
    }).catch(function () {
      btn.textContent = 'Error';
      setTimeout(function () {
        btn.textContent = 'Copy';
      }, 1800);
    });
  }

  function handleDelete(id, card) {
    chrome.runtime.sendMessage({ type: 'DELETE_HISTORY', id: id }, function () {
      allEntries = allEntries.filter(function (e) { return e.id !== id; });
      filteredEntries = filteredEntries.filter(function (e) { return e.id !== id; });
      displayedCount = Math.max(0, displayedCount - 1);
      card.remove();
      updateCountLabel();
      checkEmpty();
    });
  }

  function handleExpand(card, btn) {
    var expanded = card.classList.toggle('history-card--expanded');
    btn.textContent = expanded ? 'Show Less' : 'Show Full';
  }

  function renderPage(entries, append) {
    var list = document.getElementById('historyList');
    if (!append) {
      list.innerHTML = '';
      displayedCount = 0;
    }

    var end = Math.min(displayedCount + PAGE_SIZE, entries.length);
    var fragment = document.createDocumentFragment();
    for (var i = displayedCount; i < end; i++) {
      fragment.appendChild(createCard(entries[i]));
    }
    list.appendChild(fragment);
    displayedCount = end;

    var loadMoreWrap = document.getElementById('loadMoreWrap');
    if (displayedCount < entries.length) {
      loadMoreWrap.hidden = false;
    } else {
      loadMoreWrap.hidden = true;
    }
  }

  function checkEmpty() {
    var emptyState = document.getElementById('emptyState');
    var list = document.getElementById('historyList');
    if (filteredEntries.length === 0) {
      emptyState.hidden = false;
      list.hidden = true;
      document.getElementById('loadMoreWrap').hidden = true;
    } else {
      emptyState.hidden = true;
      list.hidden = false;
    }
    updateCountLabel();
  }

  function updateCountLabel() {
    var countEl = document.getElementById('historyCount');
    if (filteredEntries.length === 0) {
      countEl.textContent = '';
    } else if (filteredEntries.length === allEntries.length) {
      countEl.textContent = allEntries.length + ' extraction' + (allEntries.length !== 1 ? 's' : '');
    } else {
      countEl.textContent = filteredEntries.length + ' of ' + allEntries.length + ' extractions';
    }
  }

  function applyFilter(query) {
    var q = query.trim().toLowerCase();
    if (!q) {
      filteredEntries = allEntries.slice();
    } else {
      filteredEntries = allEntries.filter(function (entry) {
        return (
          entry.text.toLowerCase().indexOf(q) !== -1 ||
          (entry.url || '').toLowerCase().indexOf(q) !== -1 ||
          (entry.title || '').toLowerCase().indexOf(q) !== -1
        );
      });
    }
    renderPage(filteredEntries, false);
    checkEmpty();
  }

  function attachSearchListeners() {
    var input = document.getElementById('searchInput');
    var clearBtn = document.getElementById('searchClearBtn');

    input.addEventListener('input', function () {
      var hasValue = input.value.length > 0;
      clearBtn.hidden = !hasValue;
      applyFilter(input.value);
    });

    clearBtn.addEventListener('click', function () {
      input.value = '';
      clearBtn.hidden = true;
      applyFilter('');
      input.focus();
    });
  }

  function attachClearAll() {
    var btn = document.getElementById('clearAllBtn');
    btn.addEventListener('click', function () {
      if (allEntries.length === 0) return;
      var confirmed = window.confirm('Delete all extraction history? This action cannot be undone.');
      if (!confirmed) return;

      chrome.runtime.sendMessage({ type: 'CLEAR_HISTORY' }, function () {
        allEntries = [];
        filteredEntries = [];
        displayedCount = 0;
        document.getElementById('historyList').innerHTML = '';
        checkEmpty();
      });
    });
  }

  function attachLoadMore() {
    document.getElementById('loadMoreBtn').addEventListener('click', function () {
      renderPage(filteredEntries, true);
    });
  }

  function applyTheme(settings) {
    if (!settings) return;
    var theme = settings.theme || 'dark';
    var resolved = theme;
    if (theme === 'system') {
      resolved = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }
    document.body.setAttribute('data-theme', resolved);
  }

  function loadHistory() {
    chrome.runtime.sendMessage({ type: 'GET_SETTINGS' }, function (settingsResponse) {
      applyTheme(settingsResponse && settingsResponse.settings);

      chrome.runtime.sendMessage({ type: 'GET_HISTORY' }, function (response) {
        var history = Array.isArray(response) ? response : (response && Array.isArray(response.history) ? response.history : []);
        history.sort(function (a, b) {
          return new Date(b.timestamp) - new Date(a.timestamp);
        });
        allEntries = history;
        filteredEntries = history.slice();
        checkEmpty();
        if (history.length > 0) {
          renderPage(filteredEntries, false);
        }
      });
    });
  }

  document.addEventListener('DOMContentLoaded', function () {
    loadHistory();
    attachSearchListeners();
    attachClearAll();
    attachLoadMore();
  });
}());
