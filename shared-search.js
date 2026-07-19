(function () {
  "use strict";

  const SEARCH_HISTORY_KEY = "seriesTracker.searchHistory";
  const SEARCH_HISTORY_LIMIT = 10;
  const MINI_RESULTS_LIMIT = 5;
  const SEARCH_DEBOUNCE_MS = 320;
  const tmdb = window.SeriesTrackerTMDB;

  function escapeHTML(value) {
    return String(value ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#039;");
  }

  function normalizeHistoryItem(series) {
    const id = Number(series?.id);
    const name = String(series?.name || series?.title || "").trim();
    if (!Number.isInteger(id) || id <= 0 || !name) {
      return null;
    }

    return {
      id,
      name,
      poster: series.posterUrl || series.poster || null,
      year: String(series.year || "غير محدد"),
    };
  }

  function readSearchHistory() {
    try {
      const storedItems = JSON.parse(localStorage.getItem(SEARCH_HISTORY_KEY) || "[]");
      if (!Array.isArray(storedItems)) {
        return [];
      }
      return storedItems.map(normalizeHistoryItem).filter(Boolean).slice(0, SEARCH_HISTORY_LIMIT);
    } catch {
      return [];
    }
  }

  function writeSearchHistory(seriesList) {
    const uniqueItems = [];
    const usedIds = new Set();

    seriesList.forEach((series) => {
      const item = normalizeHistoryItem(series);
      if (!item || usedIds.has(item.id) || uniqueItems.length >= SEARCH_HISTORY_LIMIT) {
        return;
      }
      usedIds.add(item.id);
      uniqueItems.push(item);
    });

    localStorage.setItem(SEARCH_HISTORY_KEY, JSON.stringify(uniqueItems));
  }

  function addSearchHistory(series) {
    const item = normalizeHistoryItem(series);
    if (!item) {
      return;
    }
    const history = readSearchHistory().filter((historyItem) => historyItem.id !== item.id);
    writeSearchHistory([item, ...history]);
  }

  function removeSearchHistory(seriesId) {
    const id = Number(seriesId);
    writeSearchHistory(readSearchHistory().filter((series) => series.id !== id));
  }

  function clearSearchHistory() {
    localStorage.removeItem(SEARCH_HISTORY_KEY);
  }

  function createSeriesDetailsUrl(seriesId) {
    return tmdb?.getDetailsUrl(seriesId) || `series-details.html?id=${encodeURIComponent(seriesId)}`;
  }

  function createMiniPoster(series) {
    const poster = series.posterUrl || series.poster || tmdb?.placeholderImage || "logo/series.png";
    return `
      <span class="mini-search-poster" aria-hidden="true">
        <img class="tmdb-poster-image" src="${escapeHTML(poster)}" alt="" data-poster-image />
      </span>
    `;
  }

  function createHistoryItem(series) {
    return `
      <div class="mini-search-row">
        <a class="mini-search-link" href="${createSeriesDetailsUrl(series.id)}" data-search-pick="${series.id}">
          ${createMiniPoster(series)}
          <span class="mini-search-name">${escapeHTML(series.name)}</span>
        </a>
        <button class="mini-search-delete" type="button" data-search-remove="${series.id}" aria-label="حذف ${escapeHTML(series.name)}">×</button>
      </div>
    `;
  }

  function createSuggestionItem(series) {
    return `
      <a class="mini-search-link mini-search-suggestion" href="${createSeriesDetailsUrl(series.id)}" data-search-pick="${series.id}">
        ${createMiniPoster(series)}
        <span class="mini-search-name">${escapeHTML(series.name)}</span>
        <span class="mini-search-year">${escapeHTML(series.year)}</span>
      </a>
    `;
  }

  function bindPanelActions(panel, items, renderHistory) {
    const itemsById = new Map(items.map((item) => [Number(item.id), item]));

    panel.querySelectorAll("[data-search-pick]").forEach((link) => {
      link.addEventListener("click", () => {
        const series = itemsById.get(Number(link.dataset.searchPick));
        if (series) {
          addSearchHistory(series);
        }
      });
    });

    panel.querySelectorAll("[data-search-remove]").forEach((button) => {
      button.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        removeSearchHistory(button.dataset.searchRemove);
        renderHistory();
      });
    });

    panel.querySelector("[data-search-clear]")?.addEventListener("click", () => {
      if (window.confirm("مسح سجل البحث؟")) {
        clearSearchHistory();
        renderHistory();
      }
    });
  }

  function initMiniSearch(container) {
    const input = container.querySelector("[data-mini-search-input]");
    const panel = container.querySelector("[data-mini-search-panel]");
    if (!input || !panel) {
      return;
    }

    let debounceTimer = 0;
    let activeController = null;
    let requestSequence = 0;

    function openPanel() {
      panel.classList.add("open");
    }

    function closePanel() {
      panel.classList.remove("open");
      activeController?.abort();
    }

    function renderHistory() {
      const history = readSearchHistory();
      if (!history.length) {
        panel.innerHTML = `
          <div class="mini-search-heading">عمليات البحث الأخيرة</div>
          <p class="mini-search-empty">لا توجد عمليات بحث سابقة.</p>
        `;
        openPanel();
        return;
      }

      panel.innerHTML = `
        <div class="mini-search-heading">عمليات البحث الأخيرة</div>
        <div class="mini-search-list">${history.map(createHistoryItem).join("")}</div>
        <button class="mini-search-clear" type="button" data-search-clear>مسح سجل البحث</button>
      `;
      bindPanelActions(panel, history, renderHistory);
      openPanel();
    }

    function renderLoading() {
      panel.innerHTML = '<p class="mini-search-empty tmdb-inline-loading"><span aria-hidden="true"></span>جارٍ البحث...</p>';
      openPanel();
    }

    function renderSuggestions(query, suggestions) {
      const resultsMarkup = suggestions.length
        ? suggestions.map(createSuggestionItem).join("")
        : '<p class="mini-search-empty">لا توجد نتائج مطابقة.</p>';

      panel.innerHTML = `
        <div class="mini-search-list">${resultsMarkup}</div>
        <a class="mini-search-view-all" href="search.html?q=${encodeURIComponent(query)}">عرض جميع النتائج</a>
      `;
      bindPanelActions(panel, suggestions, renderHistory);
      openPanel();
    }

    function renderError(error) {
      panel.innerHTML = `<p class="mini-search-empty">${escapeHTML(tmdb?.getErrorMessage(error) || "تعذر البحث حاليًا.")}</p>`;
      openPanel();
    }

    async function runSearch() {
      const query = input.value.trim();
      if (query.length < 2) {
        renderHistory();
        return;
      }

      activeController?.abort();
      activeController = new AbortController();
      const sequence = ++requestSequence;
      renderLoading();

      try {
        const response = await tmdb.searchTV(query, { page: 1, signal: activeController.signal });
        if (sequence !== requestSequence || input.value.trim() !== query) {
          return;
        }
        renderSuggestions(query, response.results.slice(0, MINI_RESULTS_LIMIT));
      } catch (error) {
        if (tmdb?.isAbortError(error) || sequence !== requestSequence) {
          return;
        }
        renderError(error);
      }
    }

    input.addEventListener("focus", () => {
      if (input.value.trim().length >= 2) {
        void runSearch();
      } else {
        renderHistory();
      }
    });

    input.addEventListener("input", () => {
      window.clearTimeout(debounceTimer);
      activeController?.abort();
      requestSequence += 1;

      if (input.value.trim().length < 2) {
        renderHistory();
        return;
      }

      renderLoading();
      debounceTimer = window.setTimeout(() => void runSearch(), SEARCH_DEBOUNCE_MS);
    });

    document.addEventListener("click", (event) => {
      if (!container.contains(event.target)) {
        closePanel();
      }
    });

    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        closePanel();
      }
    });
  }

  document.querySelectorAll("[data-mini-search]").forEach(initMiniSearch);

  window.SeriesTrackerSearch = Object.freeze({
    addSearchHistory,
    clearSearchHistory,
    createSeriesDetailsUrl,
    readSearchHistory,
    removeSearchHistory,
    searchSeries: (query, options) => tmdb.searchTV(query, options),
  });
})();
