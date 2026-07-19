(function () {
  "use strict";

  const homeSection = document.querySelector("[data-my-list-section]");
  const homeGrid = document.querySelector("#watchingSeries");
  const listGrid = document.querySelector("#myListGrid");
  const watchingPage = document.querySelector('[data-collection="watching"]');
  const watchingGrid = watchingPage?.querySelector("#collectionGrid");
  const tmdb = window.SeriesTrackerTMDB;
  let lastHomeLimit = getHomeCardLimit();
  let resizeTimer = 0;

  if (!homeSection && !listGrid && !watchingGrid) return;

  function escapeHTML(value) {
    return String(value ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#039;");
  }

  function formatRating(value) {
    const rating = Number(value);
    return Number.isFinite(rating) && rating > 0 ? rating.toFixed(1) : "—";
  }

  function getYear(firstAirDate) {
    return /^\d{4}/.test(firstAirDate || "") ? firstAirDate.slice(0, 4) : "غير محدد";
  }

  function getDetailsUrl(tvId) {
    return tmdb?.getDetailsUrl?.(tvId) || `series-details.html?id=${encodeURIComponent(tvId)}`;
  }

  function getImageUrl(path, size) {
    return tmdb?.buildImageUrl?.(path, size) || tmdb?.placeholderImage || "logo/series.png";
  }

  function getTimestampValue(timestamp) {
    if (typeof timestamp?.toMillis === "function") return timestamp.toMillis();
    if (timestamp instanceof Date) return timestamp.getTime();
    return 0;
  }

  function getProgressData(series) {
    const summary = series.progress || null;
    const totalEpisodes = Math.max(0, Number(summary?.totalEpisodes) || 0);
    const totalWatchedEpisodes = Math.max(0, Number(summary?.totalWatchedEpisodes) || 0);
    const storedPercent = Number(summary?.progressPercent);
    const calculatedPercent = totalEpisodes ? (totalWatchedEpisodes / totalEpisodes) * 100 : 0;
    const percent = Math.min(
      100,
      Math.max(0, Math.round(Number.isFinite(storedPercent) ? storedPercent : calculatedPercent))
    );
    const seasonNumber = Number(summary?.currentSeason);
    const episodeNumber = Number(summary?.currentEpisode);
    const hasCurrentEpisode =
      Number.isInteger(seasonNumber) && seasonNumber >= 0 &&
      Number.isInteger(episodeNumber) && episodeNumber > 0;
    const episodeCode = hasCurrentEpisode
      ? `S${String(seasonNumber).padStart(2, "0")}E${String(episodeNumber).padStart(2, "0")}`
      : null;
    const isCompleted = Boolean(summary?.isCompleted) || (totalEpisodes > 0 && percent === 100);

    return {
      episodeCode,
      isCompleted,
      label: isCompleted ? "مكتمل" : episodeCode || "لم تبدأ في المشاهدة بعد",
      percent,
    };
  }

  function createProgressMarkup(series, compact = false) {
    const progress = getProgressData(series);
    const statusClass = progress.isCompleted ? " is-completed" : "";
    return `
      <div class="watch-progress-summary${compact ? " is-compact" : ""}">
        <div class="watch-progress-meta">
          <span class="watch-progress-status${statusClass}" dir="auto">${escapeHTML(progress.label)}</span>
          <strong>${progress.percent}%</strong>
        </div>
        <div class="progress-track" role="progressbar" aria-label="تقدم مشاهدة ${escapeHTML(series.title)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${progress.percent}">
          <span class="watch-progress-fill" data-progress-value="${progress.percent}"></span>
        </div>
      </div>
    `;
  }

  function createHomeCard(series) {
    const card = document.createElement("a");
    const imagePath = series.backdropPath || series.posterPath;
    const image = getImageUrl(imagePath, series.backdropPath ? "w780" : "w500");

    card.className = "watch-card series-card-link";
    card.href = getDetailsUrl(series.tvId);
    card.setAttribute("aria-label", `عرض تفاصيل ${series.title}`);
    card.innerHTML = `
      <div class="watch-poster">
        <img class="tmdb-poster-image" src="${escapeHTML(image)}" alt="" loading="lazy" data-poster-image />
        <span class="poster-title">${escapeHTML(series.title)}</span>
      </div>
      <div class="card-info watch-card-info">
        <h3>${escapeHTML(series.title)}</h3>
        ${createProgressMarkup(series, true)}
      </div>
    `;
    return card;
  }

  function createMyListCard(series) {
    const card = document.createElement("article");
    const link = document.createElement("a");
    const poster = getImageUrl(series.posterPath, "w500");
    const rating = formatRating(series.voteAverage);
    const year = getYear(series.firstAirDate);

    card.className = "my-list-card";
    card.dataset.myListSeries = "";
    card.myListSeriesData = series;
    link.className = "series-card-link series-card-content-link";
    link.href = getDetailsUrl(series.tvId);
    link.setAttribute("aria-label", `عرض تفاصيل ${series.title}`);
    link.innerHTML = `
      <div class="my-list-poster">
        <img class="tmdb-poster-image" src="${escapeHTML(poster)}" alt="" loading="lazy" data-poster-image />
        <span class="my-list-score">${escapeHTML(rating)}</span>
        <div class="my-list-card-info">
          <h2>${escapeHTML(series.title)}</h2>
          <div class="my-list-meta"><span>${escapeHTML(year)}</span><span>★ ${escapeHTML(rating)}</span></div>
          ${createProgressMarkup(series)}
        </div>
      </div>
    `;
    card.appendChild(link);
    return card;
  }

  function createWatchingPageCard(series) {
    const card = document.createElement("a");
    const imagePath = series.backdropPath || series.posterPath;
    const image = getImageUrl(imagePath, series.backdropPath ? "w780" : "w500");

    card.className = "collection-card collection-watch-card series-card-link";
    card.href = getDetailsUrl(series.tvId);
    card.setAttribute("aria-label", `عرض تفاصيل ${series.title}`);
    card.innerHTML = `
      <div class="watch-poster">
        <img class="tmdb-poster-image" src="${escapeHTML(image)}" alt="" loading="lazy" data-poster-image />
        <span class="poster-title">${escapeHTML(series.title)}</span>
      </div>
      <div class="card-info watch-card-info">
        <h3>${escapeHTML(series.title)}</h3>
        ${createProgressMarkup(series, true)}
      </div>
    `;
    return card;
  }

  function animateProgressBars(container) {
    if (!container) return;
    const bars = container.querySelectorAll("[data-progress-value]");
    window.requestAnimationFrame(() => {
      bars.forEach((bar) => {
        const percent = Math.min(100, Math.max(0, Number(bar.dataset.progressValue) || 0));
        bar.style.width = `${percent}%`;
      });
    });
  }

  function replaceWithCards(container, items, createCard) {
    const fragment = document.createDocumentFragment();
    items.forEach((series) => fragment.appendChild(createCard(series)));
    container.replaceChildren(fragment);
    animateProgressBars(container);
  }

  function renderState(container, message, loading = false) {
    if (!container) return;
    const state = document.createElement("p");
    state.className = `search-empty-state${loading ? " tmdb-inline-loading" : ""}`;
    if (loading) state.innerHTML = '<span aria-hidden="true"></span>';
    state.append(document.createTextNode(message));
    container.replaceChildren(state);
  }

  function hideHomeSection() {
    if (!homeSection) return;
    homeSection.hidden = true;
    homeSection.setAttribute("aria-hidden", "true");
    homeGrid?.replaceChildren();
  }

  function getHomeCardLimit() {
    if (window.matchMedia("(max-width: 760px)").matches) return 3;
    if (window.matchMedia("(max-width: 1100px)").matches) return 4;
    return 5;
  }

  function mergeProgress(items) {
    const progressController = window.SeriesTrackerWatchProgressSummaries;
    return items.map((series) => ({
      ...series,
      progress: progressController?.get?.(series.tvId) || null,
    }));
  }

  function getHomeItems(items) {
    return [...items]
      .sort((first, second) => {
        const progressDifference =
          getTimestampValue(second.progress?.updatedAt) - getTimestampValue(first.progress?.updatedAt);
        if (progressDifference) return progressDifference;
        return getTimestampValue(second.addedAt) - getTimestampValue(first.addedAt);
      })
      .slice(0, getHomeCardLimit());
  }

  function renderAll(items, user, error = null) {
    const itemsWithProgress = mergeProgress(items);

    if (homeSection && homeGrid) {
      if (!user || error || !itemsWithProgress.length) {
        hideHomeSection();
      } else {
        replaceWithCards(homeGrid, getHomeItems(itemsWithProgress), createHomeCard);
        homeSection.hidden = false;
        homeSection.removeAttribute("aria-hidden");
      }
    }

    if (listGrid) {
      if (error) renderState(listGrid, "تعذر تحميل قائمتك حاليًا. حاول مرة أخرى.");
      else if (!user) renderState(listGrid, "سجّل الدخول لعرض المسلسلات الموجودة في قائمتك.");
      else if (!itemsWithProgress.length) renderState(listGrid, "لم تضف أي مسلسل إلى قائمتك حتى الآن.");
      else replaceWithCards(listGrid, itemsWithProgress, createMyListCard);
    }

    if (watchingGrid) {
      if (error) renderState(watchingGrid, "تعذر تحميل قائمتك حاليًا. حاول مرة أخرى.");
      else if (!user) renderState(watchingGrid, "سجّل الدخول لعرض المسلسلات الموجودة في قائمتك.");
      else if (!itemsWithProgress.length) renderState(watchingGrid, "لم تضف أي مسلسل إلى قائمتك حتى الآن.");
      else replaceWithCards(watchingGrid, itemsWithProgress, createWatchingPageCard);
    }
  }

  function renderLoading() {
    hideHomeSection();
    renderState(listGrid, "جارٍ تحميل قائمتك...", true);
    renderState(watchingGrid, "جارٍ تحميل قائمتك...", true);
  }

  function syncFromControllers() {
    const myListController = window.SeriesTrackerMyList;
    const progressController = window.SeriesTrackerWatchProgressSummaries;
    if (!myListController?.isReady?.() || !progressController?.isReady?.()) return false;
    renderAll(myListController.getAll(), myListController.getUser());
    return true;
  }

  function handleControllerUpdate() {
    if (!syncFromControllers()) renderLoading();
  }

  [
    "seriestracker:my-list-loading",
    "seriestracker:watch-progress-summaries-loading",
  ].forEach((eventName) => window.addEventListener(eventName, renderLoading));

  [
    "seriestracker:my-list-ready",
    "seriestracker:my-list-changed",
    "seriestracker:my-list-error",
    "seriestracker:my-list-controller-ready",
    "seriestracker:watch-progress-summaries-ready",
    "seriestracker:watch-progress-summaries-controller-ready",
  ].forEach((eventName) => window.addEventListener(eventName, handleControllerUpdate));

  window.addEventListener("resize", () => {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(() => {
      const nextLimit = getHomeCardLimit();
      if (nextLimit === lastHomeLimit) return;
      lastHomeLimit = nextLimit;
      syncFromControllers();
    }, 160);
  });

  if (!syncFromControllers()) renderLoading();
})();
