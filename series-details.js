(function () {
  "use strict";

  const tmdb = window.SeriesTrackerTMDB;
  const modal = document.querySelector("[data-login-modal]");
  const openLoginButtons = document.querySelectorAll("[data-open-login]");
  const closeLoginButton = document.querySelector("[data-close-login]");
  const loginForm = document.querySelector("[data-login-form]");
  const menuToggle = document.querySelector(".menu-toggle");
  const mainNav = document.querySelector(".main-nav");
  const myListActionButton = document.querySelector("[data-my-list-action]");
  const favoriteActionButton = document.querySelector("[data-favorite-action]");
  const seasonsList = document.querySelector("#seasonsList");
  const detailsHero = document.querySelector(".details-hero");
  const featuredKicker = document.querySelector("[data-featured-kicker]");
  const streamingNetworkList = document.querySelector("[data-series-networks]");
  const originalNetworkPlatforms = new Map([
    [213, "netflix"],
    [49, "hbo"],
    [2552, "apple"],
    [1024, "prime"],
    [2739, "disney"],
    [453, "hulu"],
    [174, "amc"],
    [4330, "paramount"],
    [3353, "peacock"],
  ]);
  const platformLogos = new Map([
    ["netflix", { src: "logo/netflix.png", alt: "Netflix" }],
    ["hbo", { src: "logo/HBO.png", alt: "HBO" }],
    ["apple", { src: "logo/Apple.webp", alt: "Apple TV+", inverted: true }],
    ["prime", { src: "logo/prime.webp", alt: "Prime Video" }],
    ["disney", { src: "logo/Disney.webp", alt: "Disney+" }],
    ["hulu", { src: "logo/hulu.webp", alt: "Hulu" }],
    ["amc", { src: "logo/amc.png", alt: "AMC" }],
    ["paramount", { src: "logo/Paramount.webp", alt: "Paramount+" }],
    ["peacock", { src: "logo/Peacock.png", alt: "Peacock" }],
    ["shahid", { src: "logo/shahid.webp", alt: "Shahid" }],
    ["osnplus", { src: "logo/osnplus.png", alt: "OSN+" }],
    ["starzplay", { src: "logo/starzplay.png", alt: "STARZPLAY" }],
    ["tod", { src: "logo/tod.png", alt: "TOD" }],
    ["crunchyroll", { src: "logo/crunchyroll.png", alt: "Crunchyroll" }],
  ]);

  const pageParameters = new URLSearchParams(window.location.search);
  const seriesId = Number(pageParameters.get("id"));

  function setText(selector, value) {
    const element = document.querySelector(selector);
    if (element) {
      element.textContent = value;
    }
  }

  function setPageLoading(message = "جاري تحميل بيانات المسلسل...") {
    seasonsList?.replaceChildren();
    const state = document.createElement("div");
    state.className = "search-empty-state details-data-state";
    state.innerHTML = '<span class="tmdb-inline-loading" aria-hidden="true"><span></span></span>';
    const label = document.createElement("p");
    label.textContent = message;
    state.appendChild(label);
    seasonsList?.appendChild(state);
  }

  function setPageError(message) {
    setText("[data-series-title]", "تعذر تحميل المسلسل");
    setText("[data-series-poster-title]", "SeriesTracker");
    setText("[data-series-description]", message);
    document.querySelector("[data-series-genres]")?.replaceChildren();
    seasonsList?.replaceChildren();
    const state = document.createElement("div");
    state.className = "search-empty-state details-data-state";
    state.textContent = message;
    seasonsList?.appendChild(state);
  }

  function preloadBackdrop(url) {
    if (!url) {
      return;
    }

    const image = new Image();
    image.addEventListener("load", () => {
      const backdrop = document.querySelector("[data-series-backdrop]");
      if (!backdrop) {
        return;
      }
      backdrop.style.backgroundImage = `url("${url}")`;
      backdrop.style.backgroundSize = "cover";
      backdrop.style.backgroundPosition = "center";
    });
    image.src = url;
  }

  function renderGenres(genres) {
    const container = document.querySelector("[data-series-genres]");
    if (!container) {
      return;
    }

    container.replaceChildren();
    const values = genres.length ? genres : ["غير مصنف"];
    values.forEach((genre) => {
      const badge = document.createElement("span");
      badge.textContent = genre;
      container.appendChild(badge);
    });
  }

  function getWatchProviderPlatform(providerName) {
    const name = String(providerName || "").trim().toLowerCase();
    if (name.includes("netflix")) return "netflix";
    if (name.includes("hbo") || name === "max") return "hbo";
    if (name.includes("apple tv")) return "apple";
    if (name.includes("prime video")) return "prime";
    if (name.includes("disney")) return "disney";
    if (name.includes("hulu")) return "hulu";
    if (name.includes("amc")) return "amc";
    if (name.includes("paramount")) return "paramount";
    if (name.includes("peacock")) return "peacock";
    if (name.includes("shahid")) return "shahid";
    if (name === "osn+" || name.includes("osn plus")) return "osnplus";
    if (name.includes("starzplay") || name.includes("starz play")) return "starzplay";
    if (name === "tod" || name.startsWith("tod ")) return "tod";
    if (name.includes("crunchyroll")) return "crunchyroll";
    return "";
  }

  function renderStreamingNetworks(series) {
    if (!streamingNetworkList) {
      return;
    }

    streamingNetworkList.replaceChildren();
    streamingNetworkList.hidden = true;
    if (series.isAnime) {
      return;
    }

    const platforms = new Set();
    (series.networkIds || []).forEach((networkId) => {
      const platform = originalNetworkPlatforms.get(Number(networkId));
      if (platform) platforms.add(platform);
    });
    (series.watchProviders || []).forEach((provider) => {
      const platform = getWatchProviderPlatform(provider.name);
      if (platform) platforms.add(platform);
    });
    if (!platforms.has("shahid") && (series.networkIds || []).some((networkId) => Number(networkId) === 3626)) {
      platforms.add("shahid");
    }

    if (platforms.has("netflix")) {
      const platformsShownWithNetflix = new Set(["netflix", "shahid", "osnplus", "tod", "starzplay"]);
      Array.from(platforms).forEach((platform) => {
        if (!platformsShownWithNetflix.has(platform)) platforms.delete(platform);
      });
    } else if (platforms.has("osnplus") && platforms.has("hbo")) {
      platforms.delete("hbo");
    }

    platforms.forEach((platform) => {
      const network = platformLogos.get(platform);
      const item = document.createElement("span");
      item.className = "streaming-network-item";

      const logo = document.createElement("img");
      logo.src = network.src;
      logo.alt = network.alt;
      if (platform === "hbo") {
        item.classList.add("is-hbo");
        logo.classList.add("is-hbo");
      }
      if (platform === "apple") {
        item.classList.add("is-apple");
        logo.classList.add("is-apple");
      }
      if (network.inverted) {
        logo.classList.add("is-inverted");
      }
      item.appendChild(logo);
      streamingNetworkList.appendChild(item);
    });

    streamingNetworkList.hidden = !streamingNetworkList.childElementCount;
  }

  function initializeFavoriteButton(series) {
    if (!favoriteActionButton) return;

    const favoriteData = {
      tvId: series.id,
      title: series.name,
      posterPath: series.posterPath,
      backdropPath: series.backdropPath,
      voteAverage: series.ratingValue,
      firstAirDate: series.firstAirDate,
    };
    const registerButton = () =>
      window.SeriesTrackerFavorites?.registerButton?.(favoriteActionButton, favoriteData) || false;

    if (!registerButton()) {
      window.addEventListener("seriestracker:favorites-controller-ready", registerButton, { once: true });
    }
  }

  function initializeMyListButton(series) {
    if (!myListActionButton) return;

    const myListData = {
      tvId: series.id,
      title: series.name,
      posterPath: series.posterPath,
      backdropPath: series.backdropPath,
      voteAverage: series.ratingValue,
      firstAirDate: series.firstAirDate,
    };
    const registerButton = () =>
      window.SeriesTrackerMyList?.registerButton?.(myListActionButton, myListData) || false;

    if (!registerButton()) {
      window.addEventListener("seriestracker:my-list-controller-ready", registerButton, { once: true });
    }
  }

  function initializeWatchProgress(series) {
    const progressData = {
      tvId: series.id,
      title: series.name,
      posterPath: series.posterPath,
      backdropPath: series.backdropPath,
      voteAverage: series.ratingValue,
      firstAirDate: series.firstAirDate,
      seasons: series.seasons,
    };
    const configure = () => window.SeriesTrackerWatchProgress?.configureSeries?.(progressData) || false;

    if (!configure()) {
      window.addEventListener("seriestracker:watch-progress-controller-ready", configure, { once: true });
    }
  }

  function renderSeriesDetails(series) {
    document.title = `${series.name} | SeriesTracker`;
    if (featuredKicker) {
      featuredKicker.hidden = !(series.ratingValue >= 8 && series.voteCount >= 750);
    }
    setText("[data-series-title]", series.name);
    setText("[data-series-poster-title]", series.name);
    setText("[data-series-rating]", series.rating);
    setText("[data-series-year]", series.year);
    setText("[data-series-seasons]", `${series.seasonCount} مواسم`);
    setText("[data-series-episodes]", `${series.episodeCount} حلقات`);
    setText("[data-series-status]", series.status);
    setText("[data-series-description]", series.overview);
    renderGenres(series.genres);
    renderStreamingNetworks(series);

    const poster = document.querySelector("[data-series-poster]");
    if (poster) {
      poster.classList.add("tmdb-poster-image");
      poster.classList.remove("is-ux-image-ready", "is-ux-fallback");
      delete poster.dataset.uxFallbackApplied;
      poster.alt = `بوستر ${series.name}`;
      poster.src = series.posterUrl || tmdb.placeholderImage;
    }

    preloadBackdrop(series.backdropUrl);
    renderSeasons(series.seasons);
    initializeMyListButton(series);
    initializeFavoriteButton(series);
    initializeWatchProgress(series);
    detailsHero?.classList.add("is-tmdb-ready");
  }

  function createProgressBlock() {
    const progress = document.createElement("div");
    progress.className = "season-progress";
    progress.setAttribute("aria-live", "polite");
    progress.innerHTML = `
      <div class="season-progress-info">
        <span data-progress-count>0 / 0 حلقات</span>
        <span data-progress-percent>0%</span>
      </div>
      <div class="season-progress-track" aria-hidden="true">
        <span data-progress-bar></span>
      </div>
    `;
    return progress;
  }

  function updateEpisodeState(input) {
    const row = input.closest(".episode-row");
    row?.classList.toggle("is-selected", input.checked);
    row?.classList.toggle("is-watched", input.checked);
  }

  function getWatchProgressController() {
    return window.SeriesTrackerWatchProgress || null;
  }

  function syncEpisodeInputs(root = document) {
    const controller = getWatchProgressController();
    root.querySelectorAll?.('.episodes-list input[type="checkbox"][data-episode-number]').forEach((input) => {
      const seasonNumber = Number(input.dataset.seasonNumber);
      const episodeNumber = Number(input.dataset.episodeNumber);
      const isReady = Boolean(controller?.isReady?.());
      const isPending = Boolean(
        controller?.isSeasonPending?.(seasonNumber) ||
        controller?.isEpisodePending?.(seasonNumber, episodeNumber)
      );

      input.checked = Boolean(controller?.isWatched?.(seasonNumber, episodeNumber));
      input.disabled = !controller || !isReady || isPending;
      input.setAttribute("aria-busy", String(isPending));
      updateEpisodeState(input);
    });
  }

  function updateSeasonProgress(card) {
    const seasonNumber = Number(card.dataset.seasonNumber);
    const controller = getWatchProgressController();
    const fallbackTotal = Number(card.dataset.episodeCount) || 0;
    const checkboxes = Array.from(card.querySelectorAll('.episodes-list input[type="checkbox"]'));
    const fallbackWatched = checkboxes.filter((checkbox) => checkbox.checked).length;
    const seasonProgress = controller?.getSeasonProgress?.(seasonNumber);
    const watchedCount = seasonProgress?.watchedCount ?? fallbackWatched;
    const totalCount = seasonProgress?.totalEpisodes ?? fallbackTotal;
    const percent = seasonProgress?.progressPercent ?? (totalCount ? Math.round((watchedCount / totalCount) * 1000) / 10 : 0);
    const isComplete = seasonProgress?.isCompleted ?? (totalCount > 0 && watchedCount === totalCount);

    const count = card.querySelector("[data-progress-count]");
    const percentLabel = card.querySelector("[data-progress-percent]");
    const bar = card.querySelector("[data-progress-bar]");
    if (count) count.textContent = `${watchedCount} / ${totalCount} حلقات`;
    if (percentLabel) percentLabel.textContent = `${percent}%`;
    if (bar) bar.style.width = `${percent}%`;
    card.classList.toggle("is-complete", isComplete);
    card.querySelector(".season-complete")?.setAttribute("aria-hidden", String(!isComplete));

    const panel = card.querySelector(".season-panel");
    if (panel && card.classList.contains("is-open")) {
      panel.style.maxHeight = `${panel.scrollHeight}px`;
    }
  }

  function updateSeasonControls(card) {
    const controller = getWatchProgressController();
    const seasonNumber = Number(card.dataset.seasonNumber);
    const isPending = Boolean(controller?.isSeasonPending?.(seasonNumber));
    const isLoaded = card.dataset.loadState === "loaded";
    card.querySelectorAll(".season-actions button").forEach((button) => {
      button.disabled = !controller || !controller.isReady?.() || !isLoaded || isPending;
      button.setAttribute("aria-busy", String(isPending));
    });
  }

  function updateAllWatchProgressUi() {
    document.querySelectorAll(".season-card").forEach((card) => {
      syncEpisodeInputs(card);
      updateSeasonProgress(card);
      updateSeasonControls(card);
    });
  }

  function renderEpisodes(card, episodes) {
    const list = card.querySelector(".episodes-list");
    if (!list) {
      return;
    }

    const seasonNumber = Number(card.dataset.seasonNumber);
    getWatchProgressController()?.registerSeasonEpisodes?.(seasonNumber, episodes);

    list.replaceChildren();
    if (!episodes.length) {
      const empty = document.createElement("p");
      empty.className = "season-load-state";
      empty.textContent = "لا توجد حلقات متاحة لهذا الموسم.";
      list.appendChild(empty);
      updateSeasonProgress(card);
      return;
    }

    episodes.forEach((episode) => {
      const row = document.createElement("label");
      row.className = "episode-row";

      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.dataset.seasonNumber = String(seasonNumber);
      checkbox.dataset.episodeNumber = String(episode.number);
      checkbox.setAttribute("aria-label", `تحديد الحلقة ${episode.number} كمشاهدة`);
      checkbox.addEventListener("click", (event) => {
        event.preventDefault();
        const controller = getWatchProgressController();
        if (!controller) return;
        void controller.toggleEpisode({
          seasonNumber,
          episodeNumber: episode.number,
        });
      });

      const number = document.createElement("span");
      number.className = "episode-number";
      number.textContent = `الحلقة ${episode.number}`;

      const name = document.createElement("span");
      name.className = "episode-name";
      name.textContent = episode.name;

      const date = document.createElement("span");
      date.className = "episode-date";
      date.textContent = episode.airDate || "تاريخ العرض غير متوفر";

      row.append(checkbox, number, name, date);
      list.appendChild(row);
    });

    syncEpisodeInputs(card);
    updateSeasonProgress(card);
    updateSeasonControls(card);
  }

  function setSeasonOpen(card, isOpen) {
    const toggle = card.querySelector(".season-toggle");
    const panel = card.querySelector(".season-panel");
    card.classList.toggle("is-open", isOpen);
    toggle?.setAttribute("aria-expanded", String(isOpen));
    if (panel) {
      panel.style.maxHeight = isOpen ? `${panel.scrollHeight}px` : "0px";
    }
  }

  async function loadSeason(card) {
    if (card.dataset.loadState === "loaded" || card.dataset.loadState === "loading") {
      return;
    }

    card.dataset.loadState = "loading";
    const list = card.querySelector(".episodes-list");
    if (list) {
      list.innerHTML = '<p class="season-load-state"><span class="tmdb-inline-loading" aria-hidden="true"><span></span></span> جاري تحميل الحلقات...</p>';
    }
    setSeasonOpen(card, true);

    try {
      const season = await tmdb.getSeasonDetails(seriesId, Number(card.dataset.seasonNumber));
      card.dataset.loadState = "loaded";
      renderEpisodes(card, season.episodes);
      setSeasonOpen(card, true);
      updateSeasonControls(card);
    } catch (error) {
      card.dataset.loadState = "idle";
      if (list) {
        list.replaceChildren();
        const errorMessage = document.createElement("p");
        errorMessage.className = "season-load-state";
        errorMessage.textContent = tmdb.getErrorMessage(error, "لم يتم العثور على حلقات هذا الموسم.");
        list.appendChild(errorMessage);
      }
      setSeasonOpen(card, true);
      updateSeasonControls(card);
    }
  }

  function createSeasonCard(season) {
    const card = document.createElement("article");
    card.className = "season-card";
    card.dataset.season = "";
    card.dataset.seasonNumber = String(season.number);
    card.dataset.episodeCount = String(season.episodeCount);
    card.dataset.loadState = "idle";

    const top = document.createElement("div");
    top.className = "season-top";

    const toggle = document.createElement("button");
    toggle.className = "season-toggle";
    toggle.type = "button";
    toggle.setAttribute("aria-expanded", "false");

    const arrow = document.createElement("span");
    arrow.className = "season-arrow";
    arrow.textContent = "›";

    const titleGroup = document.createElement("span");
    const title = document.createElement("strong");
    title.textContent = season.name;
    const complete = document.createElement("span");
    complete.className = "season-complete";
    complete.setAttribute("aria-hidden", "true");
    complete.textContent = "✓ مكتمل";
    const count = document.createElement("small");
    count.textContent = `${season.episodeCount} حلقات`;
    titleGroup.append(title, complete, count);
    toggle.append(arrow, titleGroup);

    const actions = document.createElement("div");
    actions.className = "season-actions";
    actions.innerHTML = '<button type="button" data-select-season>تحديد الكل</button><button type="button" data-clear-season>إلغاء التحديد</button>';
    top.append(toggle, actions);

    const panel = document.createElement("div");
    panel.className = "season-panel";
    const episodes = document.createElement("div");
    episodes.className = "episodes-list";
    panel.appendChild(episodes);

    card.append(top, createProgressBlock(), panel);

    top.addEventListener("click", async (event) => {
      if (event.target.closest(".season-actions")) {
        return;
      }
      const shouldOpen = !card.classList.contains("is-open");
      setSeasonOpen(card, shouldOpen);
      if (shouldOpen) {
        await loadSeason(card);
      }
    });

    const updateWholeSeason = async (watched) => {
      if (card.dataset.loadState !== "loaded") {
        await loadSeason(card);
      }
      if (card.dataset.loadState !== "loaded") return;

      const episodes = Array.from(
        card.querySelectorAll('.episodes-list input[type="checkbox"][data-episode-number]')
      ).map((checkbox) => ({
        seasonNumber: Number(checkbox.dataset.seasonNumber),
        episodeNumber: Number(checkbox.dataset.episodeNumber),
      }));
      await getWatchProgressController()?.setSeasonWatched?.(season.number, episodes, watched);
    };

    actions.querySelector("[data-select-season]")?.addEventListener("click", () => {
      void updateWholeSeason(true);
    });

    actions.querySelector("[data-clear-season]")?.addEventListener("click", () => {
      void updateWholeSeason(false);
    });

    updateSeasonProgress(card);
    updateSeasonControls(card);
    setSeasonOpen(card, false);
    return card;
  }

  function renderSeasons(seasons) {
    seasonsList?.replaceChildren();
    if (!seasons.length) {
      const state = document.createElement("div");
      state.className = "search-empty-state details-data-state";
      state.textContent = "لا توجد مواسم متاحة لهذا المسلسل.";
      seasonsList?.appendChild(state);
      return;
    }

    const fragment = document.createDocumentFragment();
    seasons.forEach((season) => fragment.appendChild(createSeasonCard(season)));
    seasonsList?.appendChild(fragment);
  }

  function openModal() {
    modal?.classList.add("open");
    modal?.setAttribute("aria-hidden", "false");
    document.body.classList.add("modal-open");
    closeLoginButton?.focus();
  }

  function closeModal() {
    modal?.classList.remove("open");
    modal?.setAttribute("aria-hidden", "true");
    document.body.classList.remove("modal-open");
  }

  function bindPageControls() {
    openLoginButtons.forEach((button) => button.addEventListener("click", openModal));
    closeLoginButton?.addEventListener("click", closeModal);
    loginForm?.addEventListener("submit", (event) => event.preventDefault());
    menuToggle?.addEventListener("click", () => {
      const isOpen = mainNav?.classList.toggle("open") || false;
      menuToggle.setAttribute("aria-expanded", String(isOpen));
    });

  }

  [
    "seriestracker:watch-progress-loading",
    "seriestracker:watch-progress-ready",
    "seriestracker:watch-progress-changed",
    "seriestracker:watch-progress-saved",
    "seriestracker:watch-progress-error",
  ].forEach((eventName) => window.addEventListener(eventName, updateAllWatchProgressUi));

  window.addEventListener("seriestracker:watch-progress-controller-ready", () => {
    updateAllWatchProgressUi();
  });

  async function initializeDetailsPage() {
    bindPageControls();
    if (!tmdb) {
      setPageError("تعذر تشغيل خدمة بيانات المسلسلات حاليًا.");
      return;
    }
    if (!Number.isInteger(seriesId) || seriesId <= 0) {
      setPageError("لم يتم تحديد مسلسل صالح لعرض تفاصيله.");
      return;
    }

    setPageLoading();
    try {
      const series = await tmdb.getTVDetails(seriesId);
      renderSeriesDetails(series);
    } catch (error) {
      setPageError(tmdb.getErrorMessage(error));
    }
  }

  initializeDetailsPage();
})();
