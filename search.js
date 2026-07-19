(function () {
  "use strict";

  const resultsContainer = document.querySelector("#searchResults");
  const resultsTitle = document.querySelector("#results-title");
  const resultsContext = document.querySelector("[data-results-context]");
  const searchInput = document.querySelector("[data-search-input]");
  const loadMoreButton = document.querySelector("[data-search-load-more]");
  const loadMoreSpinner = document.querySelector("[data-load-more-spinner]");
  const openFilterButton = document.querySelector("[data-open-filter-modal]");
  const filterCountBadge = document.querySelector("[data-filter-count]");
  const filterModalBackdrop = document.querySelector("[data-filter-modal]");
  const filterModal = filterModalBackdrop.querySelector(".discover-filter-modal");
  const closeFilterButton = document.querySelector("[data-close-filter-modal]");
  const applyFiltersButton = document.querySelector("[data-apply-filters]");
  const clearFiltersButton = document.querySelector("[data-reset-filters]");
  const appliedFiltersContainer = document.querySelector("[data-active-filters]");
  const draftFiltersContainer = document.querySelector("[data-draft-active-filters]");
  const sortOptionsContainer = document.querySelector("[data-sort-options]");
  const genreOptionsContainer = document.querySelector("[data-genre-options]");
  const networkOptionsContainer = document.querySelector("[data-network-options]");
  const yearOptionsContainer = document.querySelector("[data-year-options]");
  const yearSearchInput = document.querySelector("[data-year-search]");
  const yearPickerLayer = document.querySelector("[data-year-picker]");
  const openYearPickerButton = document.querySelector("[data-open-year-picker]");
  const closeYearPickerButton = document.querySelector("[data-close-year-picker]");
  const yearPickerSummary = document.querySelector("[data-year-picker-summary]");
  const loginModal = document.querySelector("[data-login-modal]");
  const openLoginButtons = document.querySelectorAll("[data-open-login]");
  const closeLoginButton = document.querySelector("[data-close-login]");
  const loginForm = document.querySelector(".login-form");
  const menuToggle = document.querySelector(".menu-toggle");
  const mainNav = document.querySelector(".main-nav");
  const tmdb = window.SeriesTrackerTMDB;
  const searchHistory = window.SeriesTrackerSearch;
  const SEARCH_DEBOUNCE_MS = 380;
  const RESULTS_PER_BATCH = 20;
  const DEFAULT_SORT = "popularity_desc";

  const sortGroups = Object.freeze([
    {
      label: "الشعبية",
      options: [
        { value: "popularity_desc", label: "الأكثر شعبية" },
        { value: "popularity_asc", label: "الأقل شعبية" },
      ],
    },
    {
      label: "التقييم",
      options: [
        { value: "rating_desc", label: "الأعلى تقييمًا" },
        { value: "rating_asc", label: "الأقل تقييمًا" },
      ],
    },
    {
      label: "تاريخ الإصدار",
      options: [
        { value: "date_desc", label: "الأحدث إصدارًا" },
        { value: "date_asc", label: "الأقدم إصدارًا" },
      ],
    },
    {
      label: "الترتيب الأبجدي",
      options: [
        { value: "name_asc", label: "A → Z" },
        { value: "name_desc", label: "Z → A" },
      ],
    },
  ]);
  const sortMap = Object.freeze({
    popularity_desc: "popularity.desc",
    popularity_asc: "popularity.asc",
    rating_desc: "vote_average.desc",
    rating_asc: "vote_average.asc",
    date_desc: "first_air_date.desc",
    date_asc: "first_air_date.asc",
    name_asc: "name.asc",
    name_desc: "name.desc",
  });
  const sortAliases = Object.freeze(
    Object.fromEntries(Object.entries(sortMap).map(([internalValue, tmdbValue]) => [tmdbValue, internalValue]))
  );
  const sortLabels = new Map(
    sortGroups.flatMap((group) => group.options.map((option) => [option.value, option.label]))
  );
  const bilingualGenreLabels = Object.freeze({
    16: "رسوم متحركة (Animation)",
    18: "دراما (Drama)",
    35: "كوميديا (Comedy)",
    37: "ويسترن (Western)",
    80: "جريمة (Crime)",
    99: "وثائقي (Documentary)",
    9648: "غموض (Mystery)",
    10751: "عائلي (Family)",
    10759: "حركة ومغامرة (Action & Adventure)",
    10762: "أطفال (Kids)",
    10763: "أخبار (News)",
    10764: "واقع (Reality)",
    10765: "خيال علمي وفانتازيا (Sci-Fi & Fantasy)",
    10766: "أوبرا صابونية (Soap)",
    10767: "حواري (Talk)",
    10768: "حرب وسياسة (War & Politics)",
  });

  const urlParams = new URLSearchParams(window.location.search);
  const sortParameter = urlParams.get("sort") || "";
  const initialSort = sortMap[sortParameter] ? sortParameter : sortAliases[sortParameter] || DEFAULT_SORT;

  function parseFilterIds(primaryName, legacyName) {
    const rawValue = urlParams.get(primaryName) || urlParams.get(legacyName) || "";
    return [...new Set(rawValue.split(",").map(Number).filter((value) => Number.isInteger(value) && value > 0))];
  }

  const requestedGenres = parseFilterIds("genres", "genre");
  const requestedNetworks = parseFilterIds("networks", "network").filter((networkId) =>
    tmdb.networkOptions.some((network) => network.id === networkId)
  );
  const currentYearValue = new Date().getFullYear();
  const requestedYear = Number(urlParams.get("year")) || 0;
  const filters = {
    sort: initialSort,
    genreIds: requestedGenres,
    networkIds: requestedNetworks,
    year: requestedYear >= 1950 && requestedYear <= currentYearValue ? String(requestedYear) : "",
  };

  let draftFilters = cloneFilters(filters);
  let genres = [];
  let activeController = null;
  let activeRequest = 0;
  let currentPage = 0;
  let totalPages = 0;
  let currentQuery = (urlParams.get("q") || "").trim();
  let loadedResults = [];
  let pendingResults = [];
  let debounceTimer = 0;
  let toastTimer = 0;

  function escapeHTML(value) {
    return String(value ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#039;");
  }

  function cloneFilters(source) {
    return {
      sort: source.sort,
      genreIds: [...source.genreIds],
      networkIds: [...source.networkIds],
      year: source.year,
    };
  }

  function getActiveFilterCount(source) {
    return Number(source.sort !== DEFAULT_SORT) + source.genreIds.length + source.networkIds.length + Number(Boolean(source.year));
  }

  function getGenreLabel(genreId) {
    const genre = genres.find((item) => item.id === Number(genreId));
    return bilingualGenreLabels[genreId] || genre?.name || "كل الأنواع";
  }

  function getGenreArabicLabel(genreId) {
    return getGenreLabel(genreId).split(" (")[0];
  }

  function getNetworkLabel(networkId) {
    return tmdb.networkOptions.find((network) => network.id === Number(networkId))?.name || "كل الشبكات";
  }

  function createChoiceButton(key, value, label, currentValue, extraClass = "") {
    const button = document.createElement("button");
    const isMultiSelect = key === "genre" || key === "network";
    const normalizedValue = String(value);
    const selectedValues = Array.isArray(currentValue) ? currentValue.map(String) : [String(currentValue)];
    const isSelected = Array.isArray(currentValue)
      ? normalizedValue === "0"
        ? currentValue.length === 0
        : selectedValues.includes(normalizedValue)
      : normalizedValue === String(currentValue);
    button.className = `discover-modal-choice ${extraClass}`.trim();
    button.type = "button";
    button.dataset.filterChoice = key;
    button.dataset.value = normalizedValue;
    button.setAttribute("role", isMultiSelect ? "checkbox" : "radio");
    button.setAttribute("aria-checked", String(isSelected));
    let labelMarkup = `<span>${escapeHTML(label)}</span>`;
    const bilingualMatch = key === "genre" ? label.match(/^(.*?) \((.*)\)$/) : null;
    if (bilingualMatch) {
      labelMarkup = `<span class="discover-genre-label"><span>${escapeHTML(bilingualMatch[1])}</span><span class="discover-genre-en" dir="ltr">(${escapeHTML(bilingualMatch[2])})</span></span>`;
    } else if (key === "network" || (key === "sort" && String(value).startsWith("name_"))) {
      labelMarkup = `<span class="discover-ltr-label" dir="ltr">${escapeHTML(label)}</span>`;
    }
    button.innerHTML = `${labelMarkup}<span class="discover-choice-check" aria-hidden="true">✓</span>`;
    return button;
  }

  function populateSortOptions() {
    const fragment = document.createDocumentFragment();
    sortGroups.forEach((group) => {
      const wrapper = document.createElement("div");
      wrapper.className = "discover-sort-group";
      const title = document.createElement("h4");
      title.textContent = group.label;
      const choices = document.createElement("div");
      choices.className = "discover-sort-group-options";
      group.options.forEach((option) => {
        choices.appendChild(createChoiceButton("sort", option.value, option.label, draftFilters.sort));
      });
      wrapper.append(title, choices);
      fragment.appendChild(wrapper);
    });
    sortOptionsContainer.replaceChildren(fragment);
  }

  function populateNetworks() {
    const fragment = document.createDocumentFragment();
    fragment.appendChild(createChoiceButton("network", 0, "كل الشبكات", draftFilters.networkIds, "discover-network-choice"));
    tmdb.networkOptions.forEach((network) => {
      fragment.appendChild(createChoiceButton("network", network.id, network.name, draftFilters.networkIds, "discover-network-choice"));
    });
    networkOptionsContainer.replaceChildren(fragment);
  }

  function populateYears() {
    const fragment = document.createDocumentFragment();
    fragment.appendChild(createChoiceButton("year", "", "كل السنوات", draftFilters.year, "discover-year-choice"));
    for (let year = currentYearValue; year >= 1950; year -= 1) {
      fragment.appendChild(createChoiceButton("year", year, String(year), draftFilters.year, "discover-year-choice"));
    }
    yearOptionsContainer.replaceChildren(fragment);
  }

  async function populateGenres() {
    try {
      genres = await tmdb.getTVGenres();
      const availableGenreIds = new Set(genres.map((genre) => genre.id));
      filters.genreIds = filters.genreIds.filter((genreId) => availableGenreIds.has(genreId));
      draftFilters.genreIds = draftFilters.genreIds.filter((genreId) => availableGenreIds.has(genreId));
      const fragment = document.createDocumentFragment();
      fragment.appendChild(createChoiceButton("genre", 0, "كل الأنواع", draftFilters.genreIds, "discover-genre-choice"));
      genres.forEach((genre) => {
        fragment.appendChild(createChoiceButton("genre", genre.id, getGenreLabel(genre.id), draftFilters.genreIds, "discover-genre-choice"));
      });
      genreOptionsContainer.replaceChildren(fragment);
      updateAppliedFilterInterface();
      updateDraftFilterInterface();
    } catch {
      genreOptionsContainer.innerHTML = '<p class="search-empty-state">تعذر تحميل الأنواع حاليًا.</p>';
    }
  }

  function setChoiceSelection(container, selectedValue) {
    const selectedValues = Array.isArray(selectedValue) ? selectedValue.map(String) : [String(selectedValue)];
    container.querySelectorAll("[data-filter-choice]").forEach((choice) => {
      const isSelected = Array.isArray(selectedValue)
        ? choice.dataset.value === "0"
          ? selectedValue.length === 0
          : selectedValues.includes(choice.dataset.value)
        : choice.dataset.value === String(selectedValue);
      choice.setAttribute("aria-checked", String(isSelected));
    });
  }

  function createFilterChip(key, label, draft = false, value = "") {
    const chip = document.createElement("button");
    chip.className = "discover-filter-chip";
    chip.type = "button";
    chip.dataset.removeFilter = key;
    if (value !== "") chip.dataset.filterValue = String(value);
    if (draft) chip.dataset.draftFilter = "";
    chip.setAttribute("aria-label", `إلغاء فلتر ${label}`);
    chip.innerHTML = `<span>${escapeHTML(label)}</span><span aria-hidden="true">×</span>`;
    return chip;
  }

  function renderFilterChips(container, source, draft = false) {
    const fragment = document.createDocumentFragment();
    let count = 0;
    if (source.sort !== DEFAULT_SORT) {
      fragment.appendChild(createFilterChip("sort", sortLabels.get(source.sort), draft));
      count += 1;
    }
    source.genreIds.forEach((genreId) => {
      fragment.appendChild(createFilterChip("genre", getGenreArabicLabel(genreId), draft, genreId));
      count += 1;
    });
    source.networkIds.forEach((networkId) => {
      fragment.appendChild(createFilterChip("network", getNetworkLabel(networkId), draft, networkId));
      count += 1;
    });
    if (source.year) {
      fragment.appendChild(createFilterChip("year", source.year, draft));
      count += 1;
    }
    container.replaceChildren(fragment);
    container.hidden = count === 0;
  }

  function updateAppliedFilterInterface() {
    const count = getActiveFilterCount(filters);
    filterCountBadge.textContent = String(count);
    filterCountBadge.hidden = count === 0;
    openFilterButton.classList.toggle("has-active-filters", count > 0);
    openFilterButton.setAttribute("aria-label", count ? `الفلاتر، ${count} مفعلة` : "الفلاتر");
    renderFilterChips(appliedFiltersContainer, filters);
  }

  function updateDraftFilterInterface() {
    setChoiceSelection(sortOptionsContainer, draftFilters.sort);
    setChoiceSelection(genreOptionsContainer, draftFilters.genreIds);
    setChoiceSelection(networkOptionsContainer, draftFilters.networkIds);
    setChoiceSelection(yearOptionsContainer, draftFilters.year);
    yearPickerSummary.textContent = draftFilters.year || "كل السنوات";
    renderFilterChips(draftFiltersContainer, draftFilters, true);
    clearFiltersButton.disabled = getActiveFilterCount(draftFilters) === 0;
  }

  function updateResultsContext() {
    const query = searchInput.value.trim();
    if (query.length >= 2) {
      resultsContext.textContent = `نتائج البحث عن: ${query}`;
      resultsContext.hidden = false;
      return;
    }
    if (filters.sort !== DEFAULT_SORT) {
      resultsContext.textContent = `عرض حسب: ${sortLabels.get(filters.sort)}`;
      resultsContext.hidden = false;
      return;
    }
    resultsContext.textContent = "";
    resultsContext.hidden = true;
  }

  function updateUrl() {
    const url = new URL(window.location.href);
    const query = searchInput.value.trim();
    query ? url.searchParams.set("q", query) : url.searchParams.delete("q");
    filters.sort === DEFAULT_SORT ? url.searchParams.delete("sort") : url.searchParams.set("sort", sortMap[filters.sort]);
    filters.genreIds.length ? url.searchParams.set("genres", filters.genreIds.join(",")) : url.searchParams.delete("genres");
    url.searchParams.delete("genre");
    filters.networkIds.length ? url.searchParams.set("networks", filters.networkIds.join(",")) : url.searchParams.delete("networks");
    url.searchParams.delete("network");
    filters.year ? url.searchParams.set("year", filters.year) : url.searchParams.delete("year");
    window.history.replaceState(null, "", url);
  }

  function setLoadMoreVisible(isVisible) {
    loadMoreButton.hidden = !isVisible;
    if (!isVisible) {
      loadMoreButton.disabled = false;
      loadMoreButton.removeAttribute("aria-busy");
      loadMoreSpinner.hidden = true;
      loadMoreButton.querySelector("span:last-child").textContent = "تحميل المزيد";
    }
  }

  function setLoading(isLoading, append = false) {
    if (append) {
      loadMoreButton.disabled = isLoading;
      loadMoreButton.setAttribute("aria-busy", String(isLoading));
      loadMoreSpinner.hidden = !isLoading;
      loadMoreButton.querySelector("span:last-child").textContent = isLoading ? "جارٍ التحميل..." : "تحميل المزيد";
      if (!isLoading) loadMoreButton.removeAttribute("aria-busy");
      return;
    }
    resultsContainer.setAttribute("aria-busy", String(isLoading));
    if (isLoading) {
      const message = currentQuery.length >= 2 ? "جارٍ البحث..." : "جارٍ تحميل المسلسلات...";
      resultsContainer.innerHTML = `<p class="search-empty-state tmdb-inline-loading"><span aria-hidden="true"></span>${message}</p>`;
    } else {
      resultsContainer.removeAttribute("aria-busy");
    }
  }

  function createSearchCard(series) {
    const card = document.createElement("article");
    const link = document.createElement("a");
    const poster = series.posterUrl || tmdb.placeholderImage;
    const genreText = series.genres.length ? series.genres.join(" • ") : "مسلسل تلفزيوني";
    card.className = "search-result-card";
    card.dataset.seriesId = String(series.id);
    link.className = "series-card-link series-card-content-link";
    link.href = tmdb.getDetailsUrl(series.id);
    link.setAttribute("aria-label", `عرض تفاصيل ${series.name}`);
    link.innerHTML = `
      <div class="search-result-poster">
        <img class="tmdb-poster-image" src="${escapeHTML(poster)}" alt="" loading="lazy" data-poster-image />
      </div>
      <div class="search-result-info">
        <h3>${escapeHTML(series.name)}</h3>
        <div class="search-result-meta">
          <span class="star" aria-hidden="true">★</span>
          <span>${escapeHTML(series.rating)}</span>
          <span>${escapeHTML(series.year)}</span>
        </div>
        <p>${escapeHTML(genreText)}</p>
      </div>
    `;
    link.addEventListener("click", () => searchHistory?.addSearchHistory(series));
    card.appendChild(link);
    return card;
  }

  function renderResults(results) {
    if (!results.length) {
      resultsContainer.innerHTML = '<p class="search-empty-state">لا توجد نتائج مطابقة للفلاتر المحددة.</p>';
      resultsContainer.removeAttribute("aria-busy");
      return;
    }
    const fragment = document.createDocumentFragment();
    results.forEach((series) => fragment.appendChild(createSearchCard(series)));
    resultsContainer.replaceChildren(fragment);
    resultsContainer.removeAttribute("aria-busy");
  }

  function appendResults(results) {
    if (!results.length) return;
    resultsContainer.querySelector(".search-empty-state")?.remove();
    const fragment = document.createDocumentFragment();
    results.forEach((series) => fragment.appendChild(createSearchCard(series)));
    resultsContainer.appendChild(fragment);
  }

  function renderMessage(message) {
    resultsContainer.innerHTML = `<p class="search-empty-state">${escapeHTML(message)}</p>`;
    resultsContainer.removeAttribute("aria-busy");
    setLoadMoreVisible(false);
  }

  function showDiscoverToast(message) {
    let toast = document.querySelector("[data-discover-toast]");
    if (!toast) {
      toast = document.createElement("div");
      toast.className = "auth-toast is-error";
      toast.dataset.discoverToast = "";
      toast.setAttribute("role", "status");
      toast.setAttribute("aria-live", "polite");
      toast.innerHTML = '<span class="auth-toast-mark" aria-hidden="true"></span><span data-discover-toast-message></span>';
      document.body.appendChild(toast);
    }
    toast.querySelector("[data-discover-toast-message]").textContent = message;
    window.clearTimeout(toastTimer);
    window.requestAnimationFrame(() => toast.classList.add("is-visible"));
    toastTimer = window.setTimeout(() => toast.classList.remove("is-visible"), 3200);
  }

  function compareSeries(left, right, sort) {
    const direction = sort.endsWith("_asc") ? 1 : -1;
    let difference = 0;
    if (sort.startsWith("rating_")) {
      difference = (Number(left.ratingValue) || 0) - (Number(right.ratingValue) || 0);
    } else if (sort.startsWith("date_")) {
      difference = String(left.firstAirDate || "").localeCompare(String(right.firstAirDate || ""));
    } else if (sort.startsWith("name_")) {
      difference = String(left.name).localeCompare(String(right.name), "en", {
        sensitivity: "base",
        ignorePunctuation: true,
        numeric: true,
      });
      return direction * difference;
    } else {
      difference = (Number(left.popularity) || 0) - (Number(right.popularity) || 0);
    }
    if (difference === 0) difference = (Number(left.voteCount) || 0) - (Number(right.voteCount) || 0);
    return direction * difference;
  }

  function filterSearchResults(results) {
    return results.filter((series) => {
      const matchesGenre = !filters.genreIds.length || series.genreIds.some((genreId) => filters.genreIds.includes(genreId));
      const matchesYear = !filters.year || String(series.year) === filters.year;
      const matchesNetwork =
        !filters.networkIds.length || (series.networkIds || []).some((networkId) => filters.networkIds.includes(networkId));
      return matchesGenre && matchesYear && matchesNetwork;
    });
  }

  function dedupeResults(results, existingIds = new Set()) {
    const unique = [];
    results.forEach((series) => {
      if (!existingIds.has(series.id)) {
        existingIds.add(series.id);
        unique.push(series);
      }
    });
    return unique;
  }

  async function runResults(page = 1, append = false) {
    const query = searchInput.value.trim();
    if (query.length === 1 && !append) {
      activeController?.abort();
      currentQuery = query;
      currentPage = 0;
      totalPages = 0;
      loadedResults = [];
      pendingResults = [];
      updateUrl();
      updateResultsContext();
      renderMessage("اكتب حرفين على الأقل لبدء البحث.");
      return;
    }

    activeController?.abort();
    activeController = new AbortController();
    const requestId = ++activeRequest;
    currentQuery = query;
    if (!append) pendingResults = [];
    setLoading(true, append);
    if (!append) setLoadMoreVisible(false);

    try {
      const fillsFilteredBatch = filters.sort === "rating_desc" || filters.sort === "rating_asc";
      const candidateIds = new Set(append ? loadedResults.map((series) => series.id) : []);
      const candidateResults = fillsFilteredBatch && append ? dedupeResults(pendingResults, candidateIds) : [];
      let response = null;
      let nextPage = page;
      let canFetchNextPage = !append || nextPage <= totalPages;

      do {
        if (!canFetchNextPage) break;

        let pageResponse;
        let pageResults;
        if (query.length >= 2) {
          pageResponse = await tmdb.searchTV(query, { page: nextPage, signal: activeController.signal });
          pageResults = pageResponse.results;
          if (filters.networkIds.length) pageResults = await tmdb.enrichTVResults(pageResults);
          // TMDB Search does not accept Discover filters, so supported fields are filtered per loaded page.
          pageResults = filterSearchResults(pageResults).sort((left, right) => compareSeries(left, right, filters.sort));
        } else {
          pageResponse = await tmdb.discoverTV({
            page: nextPage,
            sortBy: sortMap[filters.sort],
            genreIds: filters.genreIds,
            networkIds: filters.networkIds,
            year: filters.year,
            signal: activeController.signal,
          });
          pageResults = pageResponse.results.sort((left, right) => compareSeries(left, right, filters.sort));
        }

        if (fillsFilteredBatch) {
          pageResults = pageResults.filter((series) => !series.isAnime);
          pageResults = dedupeResults(pageResults, candidateIds);
        }

        if (requestId !== activeRequest || searchInput.value.trim() !== query) return;
        candidateResults.push(...pageResults);
        response = pageResponse;
        nextPage = pageResponse.page + 1;
        canFetchNextPage = nextPage <= pageResponse.totalPages;
      } while (fillsFilteredBatch && candidateResults.length < RESULTS_PER_BATCH && canFetchNextPage);

      const pageResults = fillsFilteredBatch
        ? candidateResults.slice(0, RESULTS_PER_BATCH)
        : candidateResults;
      pendingResults = fillsFilteredBatch ? candidateResults.slice(RESULTS_PER_BATCH) : [];

      if (requestId !== activeRequest || searchInput.value.trim() !== query) return;
      if (append) {
        const existingIds = new Set(loadedResults.map((series) => series.id));
        const newResults = dedupeResults(pageResults, existingIds);
        loadedResults.push(...newResults);
        appendResults(newResults);
      } else {
        loadedResults = dedupeResults(pageResults);
        renderResults(loadedResults);
      }
      currentPage = response?.page ?? currentPage;
      totalPages = response?.totalPages ?? totalPages;
      updateUrl();
      updateResultsContext();
      setLoadMoreVisible(pendingResults.length > 0 || currentPage < totalPages);
    } catch (error) {
      if (tmdb.isAbortError(error) || requestId !== activeRequest) return;
      if (append) {
        showDiscoverToast("تعذر تحميل المزيد من المسلسلات. حاول مرة أخرى.");
      } else {
        renderMessage(tmdb.getErrorMessage(error, "لا توجد نتائج مطابقة للفلاتر المحددة."));
      }
    } finally {
      if (requestId === activeRequest) setLoading(false, append);
    }
  }

  function scheduleSearch() {
    window.clearTimeout(debounceTimer);
    activeController?.abort();
    activeRequest += 1;
    currentQuery = searchInput.value.trim();
    if (currentQuery.length < 2) {
      void runResults();
      return;
    }
    setLoading(true, false);
    debounceTimer = window.setTimeout(() => void runResults(), SEARCH_DEBOUNCE_MS);
  }

  function resetFilterValue(target, key, value = "") {
    if (key === "sort") target.sort = DEFAULT_SORT;
    if (key === "genre") target.genreIds = target.genreIds.filter((genreId) => genreId !== Number(value));
    if (key === "network") target.networkIds = target.networkIds.filter((networkId) => networkId !== Number(value));
    if (key === "year") target.year = "";
  }

  function openYearPicker() {
    yearSearchInput.value = "";
    yearOptionsContainer.querySelectorAll("[data-filter-choice]").forEach((choice) => {
      choice.hidden = false;
    });
    yearPickerLayer.hidden = false;
    openYearPickerButton.setAttribute("aria-expanded", "true");
    window.requestAnimationFrame(() => yearPickerLayer.classList.add("open"));
    yearSearchInput.focus();
  }

  function closeYearPicker(restoreFocus = true) {
    yearPickerLayer.classList.remove("open");
    yearPickerLayer.hidden = true;
    openYearPickerButton.setAttribute("aria-expanded", "false");
    if (restoreFocus && filterModalBackdrop.classList.contains("open")) openYearPickerButton.focus();
  }

  function openFilterModal() {
    closeYearPicker(false);
    updateDraftFilterInterface();
    filterModalBackdrop.classList.add("open");
    filterModalBackdrop.setAttribute("aria-hidden", "false");
    document.body.classList.add("filters-modal-open");
    closeFilterButton.focus();
  }

  function closeFilterModal(restoreFocus = true) {
    closeYearPicker(false);
    filterModalBackdrop.classList.remove("open");
    filterModalBackdrop.setAttribute("aria-hidden", "true");
    document.body.classList.remove("filters-modal-open");
    if (restoreFocus) openFilterButton.focus();
  }

  function applyDraftFilters() {
    Object.assign(filters, cloneFilters(draftFilters));
    updateAppliedFilterInterface();
    updateUrl();
    closeFilterModal();
    void runResults();
  }

  function clearDraftFilters() {
    draftFilters = { sort: DEFAULT_SORT, genreIds: [], networkIds: [], year: "" };
    yearSearchInput.value = "";
    yearOptionsContainer.querySelectorAll("[data-filter-choice]").forEach((choice) => {
      choice.hidden = false;
    });
    updateDraftFilterInterface();
  }

  function handleDraftChoice(event) {
    const choice = event.target.closest("[data-filter-choice]");
    if (!choice) return;
    const key = choice.dataset.filterChoice;
    const value = choice.dataset.value;
    if (key === "sort") draftFilters.sort = sortMap[value] ? value : DEFAULT_SORT;
    if (key === "genre") {
      const genreId = Number(value) || 0;
      draftFilters.genreIds = genreId
        ? draftFilters.genreIds.includes(genreId)
          ? draftFilters.genreIds.filter((selectedId) => selectedId !== genreId)
          : [...draftFilters.genreIds, genreId]
        : [];
    }
    if (key === "network") {
      const networkId = Number(value) || 0;
      draftFilters.networkIds = networkId
        ? draftFilters.networkIds.includes(networkId)
          ? draftFilters.networkIds.filter((selectedId) => selectedId !== networkId)
          : [...draftFilters.networkIds, networkId]
        : [];
    }
    if (key === "year") {
      draftFilters.year = /^\d{4}$/.test(value) ? value : "";
    }
    updateDraftFilterInterface();
    if (key === "year") closeYearPicker();
  }

  function bindChoiceKeyboard(container) {
    container.addEventListener("keydown", (event) => {
      if (!["ArrowRight", "ArrowLeft", "ArrowDown", "ArrowUp"].includes(event.key)) return;
      const choices = Array.from(container.querySelectorAll("[data-filter-choice]")).filter((choice) => !choice.hidden);
      const currentIndex = choices.indexOf(document.activeElement);
      if (currentIndex < 0 || !choices.length) return;
      event.preventDefault();
      const direction = event.key === "ArrowLeft" || event.key === "ArrowDown" ? 1 : -1;
      choices[(currentIndex + direction + choices.length) % choices.length].focus();
    });
  }

  populateSortOptions();
  populateNetworks();
  populateYears();
  updateAppliedFilterInterface();
  updateDraftFilterInterface();
  void populateGenres();
  searchInput.value = currentQuery;
  resultsTitle.textContent = "اكتشف";
  updateResultsContext();
  void runResults();

  [sortOptionsContainer, genreOptionsContainer, networkOptionsContainer, yearOptionsContainer].forEach((container) => {
    container.addEventListener("click", handleDraftChoice);
    bindChoiceKeyboard(container);
  });
  yearSearchInput.addEventListener("input", () => {
    const query = yearSearchInput.value.trim();
    yearOptionsContainer.querySelectorAll("[data-filter-choice]").forEach((choice) => {
      choice.hidden = Boolean(query) && !choice.dataset.value.includes(query);
    });
  });
  draftFiltersContainer.addEventListener("click", (event) => {
    const chip = event.target.closest("[data-remove-filter]");
    if (!chip) return;
    resetFilterValue(draftFilters, chip.dataset.removeFilter, chip.dataset.filterValue);
    updateDraftFilterInterface();
  });
  appliedFiltersContainer.addEventListener("click", (event) => {
    const chip = event.target.closest("[data-remove-filter]");
    if (!chip) return;
    resetFilterValue(filters, chip.dataset.removeFilter, chip.dataset.filterValue);
    resetFilterValue(draftFilters, chip.dataset.removeFilter, chip.dataset.filterValue);
    updateAppliedFilterInterface();
    updateDraftFilterInterface();
    updateUrl();
    void runResults();
  });
  openFilterButton.addEventListener("click", openFilterModal);
  closeFilterButton.addEventListener("click", () => closeFilterModal());
  openYearPickerButton.addEventListener("click", openYearPicker);
  closeYearPickerButton.addEventListener("click", () => closeYearPicker());
  applyFiltersButton.addEventListener("click", applyDraftFilters);
  clearFiltersButton.addEventListener("click", clearDraftFilters);
  filterModalBackdrop.addEventListener("click", (event) => {
    if (event.target === filterModalBackdrop) closeFilterModal();
  });
  yearPickerLayer.addEventListener("click", (event) => {
    if (event.target === yearPickerLayer) closeYearPicker();
  });
  filterModal.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      if (!yearPickerLayer.hidden) {
        closeYearPicker();
        return;
      }
      closeFilterModal();
      return;
    }
    if (event.key !== "Tab") return;
    const focusScope = yearPickerLayer.hidden ? filterModal : yearPickerLayer;
    const focusable = Array.from(focusScope.querySelectorAll("button:not([disabled]), input:not([disabled])")).filter(
      (element) => !element.hidden && !element.closest("[hidden]")
    );
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && filterModalBackdrop.classList.contains("open")) {
      if (!yearPickerLayer.hidden) closeYearPicker();
      else closeFilterModal();
    }
  });

  searchInput.addEventListener("input", scheduleSearch);
  loadMoreButton.addEventListener("click", () => {
    if (!loadMoreButton.disabled && (pendingResults.length > 0 || currentPage < totalPages)) {
      void runResults(currentPage + 1, true);
    }
  });

  function openLoginModal() {
    loginModal?.classList.add("open");
    loginModal?.setAttribute("aria-hidden", "false");
    document.body.classList.add("modal-open");
    closeLoginButton?.focus();
  }

  function closeLoginModal() {
    loginModal?.classList.remove("open");
    loginModal?.setAttribute("aria-hidden", "true");
    document.body.classList.remove("modal-open");
  }

  openLoginButtons.forEach((button) => button.addEventListener("click", openLoginModal));
  closeLoginButton?.addEventListener("click", closeLoginModal);
  loginForm?.addEventListener("submit", (event) => event.preventDefault());
  menuToggle?.addEventListener("click", () => {
    const isOpen = mainNav?.classList.toggle("open") || false;
    menuToggle.setAttribute("aria-expanded", String(isOpen));
  });
})();
