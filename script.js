(function () {
  "use strict";

  const popularContainer = document.querySelector("#popularSeries");
  const topRatedContainer = document.querySelector("#topRatedSeries");
  const topRatedSection = document.querySelector("[data-top-rated-section]");
  const hero = document.querySelector(".hero");
  const heroBg = document.querySelector(".hero-bg");
  const heroTitle = document.querySelector(".hero-title-link");
  const heroScore = document.querySelector(".hero-score");
  const heroYear = document.querySelector(".hero-year");
  const heroSeasons = document.querySelector(".hero-seasons");
  const heroGenre = document.querySelector(".hero-genre");
  const heroDescription = document.querySelector(".hero-description");
  const heroDetailsLink = document.querySelector(".hero-actions .primary-btn");
  const heroMyListButton = document.querySelector("[data-my-list-action]");
  const heroDots = document.querySelectorAll(".hero-dots span");
  const heroArrows = document.querySelectorAll(".hero-arrow");
  const modal = document.querySelector("[data-login-modal]");
  const openLoginButtons = document.querySelectorAll("[data-open-login]");
  const closeLoginButton = document.querySelector("[data-close-login]");
  const loginForm = document.querySelector(".login-form");
  const menuToggle = document.querySelector(".menu-toggle");
  const mainNav = document.querySelector(".main-nav");
  const tmdb = window.SeriesTrackerTMDB;

  let heroSlides = [];
  let currentHeroIndex = 0;
  let heroTimer = 0;
  let topRatedLoaded = false;
  let currentHeroMyListData = null;
  let waitingForMyListController = false;
  let heroTouchStartX = null;
  let heroTouchStartY = null;
  const heroTitleHeading = heroTitle?.closest("h1");
  const heroTitleClasses = [
    "hero-title--short",
    "hero-title--medium",
    "hero-title--long",
    "hero-title--very-long",
  ];

  function escapeHTML(value) {
    return String(value ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#039;");
  }

  function formatSeasonCount(count) {
    if (count === 1) {
      return "موسم واحد";
    }
    if (count === 2) {
      return "موسمان";
    }
    if (count >= 3 && count <= 10) {
      return `${count} مواسم`;
    }
    return `${count} موسمًا`;
  }

  function getHeroTitleClass(title) {
    const characterCount = Array.from(title.trim()).length;
    if (characterCount < 12) return "hero-title--short";
    if (characterCount <= 24) return "hero-title--medium";
    if (characterCount <= 36) return "hero-title--long";
    return "hero-title--very-long";
  }

  function doesHeroTitleFit() {
    if (!heroTitleHeading || !heroTitle) {
      return true;
    }

    const headingStyle = window.getComputedStyle(heroTitleHeading);
    const lineHeight = Number.parseFloat(headingStyle.lineHeight) || Number.parseFloat(headingStyle.fontSize);
    const renderedLines = Math.round(heroTitle.scrollHeight / lineHeight);
    return renderedLines <= 2 && heroTitle.scrollHeight <= heroTitleHeading.clientHeight + 1;
  }

  function fitHeroTitle() {
    if (!heroTitleHeading || !heroTitle) {
      return;
    }

    heroTitleHeading.style.removeProperty("--hero-title-fit-size");
    const preferredSize = Number.parseFloat(window.getComputedStyle(heroTitleHeading).fontSize);
    if (doesHeroTitleFit()) {
      return;
    }

    const minimumSize = window.innerWidth <= 820 ? 24 : 30;
    let lowerBound = minimumSize;
    let upperBound = preferredSize;
    let bestSize = minimumSize;

    for (let iteration = 0; iteration < 10; iteration += 1) {
      const candidateSize = (lowerBound + upperBound) / 2;
      heroTitleHeading.style.setProperty("--hero-title-fit-size", `${candidateSize}px`);
      if (doesHeroTitleFit()) {
        bestSize = candidateSize;
        lowerBound = candidateSize;
      } else {
        upperBound = candidateSize;
      }
    }

    heroTitleHeading.style.setProperty("--hero-title-fit-size", `${bestSize}px`);

    while (!doesHeroTitleFit() && bestSize > 18) {
      bestSize -= 0.5;
      heroTitleHeading.style.setProperty("--hero-title-fit-size", `${bestSize}px`);
    }
  }

  function renderHeroTitle(title) {
    heroTitle.textContent = title;
    if (!heroTitleHeading) {
      return;
    }

    heroTitleHeading.classList.remove(...heroTitleClasses);
    heroTitleHeading.classList.add(getHeroTitleClass(title));
    fitHeroTitle();
  }

  function createPosterCard(series) {
    const card = document.createElement("article");
    const link = document.createElement("a");
    const poster = series.posterUrl || tmdb.placeholderImage;
    const seasonText = Number(series.seasonCount) > 0 ? ` • ${formatSeasonCount(series.seasonCount)}` : "";
    card.className = "poster-card";
    card.dataset.title = series.name;
    link.className = "series-card-link series-card-content-link";
    link.href = tmdb.getDetailsUrl(series.id);
    link.setAttribute("aria-label", `عرض تفاصيل ${series.name}`);
    link.innerHTML = `
      <span class="score">${escapeHTML(series.rating)}</span>
      <div class="vertical-poster">
        <img class="tmdb-poster-image" src="${escapeHTML(poster)}" alt="" loading="lazy" data-poster-image />
        <span class="poster-title">${escapeHTML(series.name)}</span>
      </div>
      <div class="card-info">
        <h3>${escapeHTML(series.name)}</h3>
        <p>${escapeHTML(series.year)}${escapeHTML(seasonText)}</p>
      </div>
    `;
    card.appendChild(link);
    return card;
  }

  function renderCards(container, list, createCard) {
    const fragment = document.createDocumentFragment();
    list.forEach((series) => fragment.appendChild(createCard(series)));
    container.replaceChildren(fragment);
  }

  function initializeHeroMyListButton(series) {
    if (!heroMyListButton) return;

    currentHeroMyListData = {
      tvId: series.id,
      title: series.name,
      posterPath: series.posterPath,
      backdropPath: series.backdropPath,
      voteAverage: series.ratingValue,
      firstAirDate: series.firstAirDate,
    };

    const registerCurrentSeries = () =>
      window.SeriesTrackerMyList?.registerButton?.(heroMyListButton, currentHeroMyListData) || false;

    if (registerCurrentSeries() || waitingForMyListController) return;
    waitingForMyListController = true;
    window.addEventListener(
      "seriestracker:my-list-controller-ready",
      () => {
        waitingForMyListController = false;
        registerCurrentSeries();
      },
      { once: true }
    );
  }

  function renderHeroSlide(index) {
    if (!heroSlides.length) {
      return;
    }

    currentHeroIndex = (index + heroSlides.length) % heroSlides.length;
    const slide = heroSlides[currentHeroIndex];
    renderHeroTitle(slide.name);
    heroScore.textContent = slide.rating;
    heroYear.textContent = slide.year;
    heroSeasons.textContent = formatSeasonCount(slide.seasonCount);
    heroGenre.textContent = slide.genres.slice(0, 3).join(" • ") || "مسلسل تلفزيوني";
    heroDescription.textContent = slide.overview;
    heroDetailsLink.href = `${tmdb.getDetailsUrl(slide.id)}&featured=1`;
    initializeHeroMyListButton(slide);
    heroBg.style.setProperty(
      "--hero-bg",
      slide.backdropUrl
        ? `url("${slide.backdropUrl}") center / cover no-repeat`
        : "linear-gradient(105deg, #111820 0%, #101720 48%, #05070b 100%)"
    );
    heroDots.forEach((dot, dotIndex) => {
      dot.hidden = dotIndex >= heroSlides.length;
      dot.classList.toggle("active", dotIndex === currentHeroIndex);
    });
  }

  function showHeroSlide(index) {
    if (!heroSlides.length) {
      return;
    }
    hero.classList.add("is-switching");
    window.setTimeout(() => {
      renderHeroSlide(index);
      hero.classList.remove("is-switching");
    }, 220);
  }

  function startHeroAuto() {
    window.clearInterval(heroTimer);
    if (heroSlides.length < 2) {
      return;
    }
    heroTimer = window.setInterval(() => showHeroSlide(currentHeroIndex + 1), 6500);
  }

  function stopHeroAuto() {
    window.clearInterval(heroTimer);
  }

  function renderHeroError(error) {
    heroTitle.textContent = "تعذر تحميل المسلسلات";
    heroScore.textContent = "—";
    heroYear.textContent = "—";
    heroSeasons.textContent = "—";
    heroGenre.textContent = "";
    heroDescription.textContent = tmdb.getErrorMessage(error);
    heroDetailsLink.removeAttribute("href");
    if (heroMyListButton) {
      heroMyListButton.disabled = true;
      heroMyListButton.setAttribute("aria-busy", "true");
    }
    heroDots.forEach((dot) => {
      dot.hidden = true;
    });
  }

  async function loadHero() {
    try {
      const trending = await tmdb.getTrendingTV({ timeWindow: "week" });
      const detailResults = await Promise.allSettled(
        trending.results.slice(0, 4).map((series) => tmdb.getTVDetails(series.id))
      );
      heroSlides = detailResults
        .filter((result) => result.status === "fulfilled")
        .map((result) => result.value);

      if (!heroSlides.length) {
        throw new Error("No hero series were available.");
      }

      renderHeroSlide(0);
      startHeroAuto();
    } catch (error) {
      renderHeroError(error);
    }
  }

  async function loadPopular() {
    popularContainer.innerHTML = '<p class="search-empty-state tmdb-inline-loading"><span aria-hidden="true"></span>جارٍ تحميل المسلسلات...</p>';
    try {
      const response = await tmdb.getPopularTV();
      const popular = await tmdb.enrichTVResults(response.results.slice(0, 6), { concurrency: 3 });
      renderCards(popularContainer, popular, createPosterCard);
    } catch (error) {
      popularContainer.innerHTML = `<p class="search-empty-state">${escapeHTML(tmdb.getErrorMessage(error))}</p>`;
    }
  }

  async function loadTopRated() {
    if (topRatedLoaded || !topRatedContainer) {
      return;
    }

    topRatedLoaded = true;
    topRatedContainer.innerHTML = '<p class="search-empty-state tmdb-inline-loading"><span aria-hidden="true"></span>جارٍ تحميل المسلسلات...</p>';
    try {
      const response = await tmdb.getTopRatedTV();
      const topRated = await tmdb.enrichTVResults(response.results.slice(0, 6));
      renderCards(topRatedContainer, topRated, createPosterCard);
    } catch (error) {
      topRatedContainer.innerHTML = `<p class="search-empty-state">${escapeHTML(tmdb.getErrorMessage(error))}</p>`;
    }
  }

  function prepareTopRatedSection() {
    if (!topRatedSection || !("IntersectionObserver" in window)) {
      void loadTopRated();
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) {
          return;
        }
        observer.disconnect();
        void loadTopRated();
      },
      { rootMargin: "320px 0px" }
    );
    observer.observe(topRatedSection);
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

  heroTitle.textContent = "جارٍ تحميل المسلسلات...";
  heroScore.textContent = "—";
  heroYear.textContent = "—";
  heroSeasons.textContent = "—";
  heroGenre.textContent = "";
  heroDescription.textContent = "يتم الآن جلب أحدث المسلسلات من TMDB.";
  void loadHero();
  void loadPopular();
  prepareTopRatedSection();

  openLoginButtons.forEach((button) => button.addEventListener("click", openModal));
  closeLoginButton?.addEventListener("click", closeModal);
  loginForm?.addEventListener("submit", (event) => event.preventDefault());
  menuToggle?.addEventListener("click", () => {
    const isOpen = mainNav?.classList.toggle("open") || false;
    menuToggle.setAttribute("aria-expanded", String(isOpen));
  });

  heroArrows.forEach((arrow, index) => {
    arrow.addEventListener("click", () => {
      showHeroSlide(currentHeroIndex + (index === 0 ? -1 : 1));
      startHeroAuto();
    });
  });
  heroDots.forEach((dot, index) => {
    dot.addEventListener("click", () => {
      if (window.matchMedia("(max-width: 820px)").matches) {
        return;
      }
      showHeroSlide(index);
      startHeroAuto();
    });
  });
  hero?.addEventListener("mouseenter", stopHeroAuto);
  hero?.addEventListener("mouseleave", startHeroAuto);
  hero?.addEventListener("focusin", stopHeroAuto);
  hero?.addEventListener("focusout", startHeroAuto);
  hero?.addEventListener(
    "touchstart",
    (event) => {
      if (!window.matchMedia("(max-width: 820px)").matches || event.touches.length !== 1) {
        return;
      }
      heroTouchStartX = event.touches[0].clientX;
      heroTouchStartY = event.touches[0].clientY;
    },
    { passive: true }
  );
  hero?.addEventListener(
    "touchend",
    (event) => {
      if (heroTouchStartX === null || heroTouchStartY === null || !window.matchMedia("(max-width: 820px)").matches) {
        heroTouchStartX = null;
        heroTouchStartY = null;
        return;
      }

      const touch = event.changedTouches[0];
      const horizontalDistance = touch.clientX - heroTouchStartX;
      const verticalDistance = touch.clientY - heroTouchStartY;
      heroTouchStartX = null;
      heroTouchStartY = null;

      if (Math.abs(horizontalDistance) < 48 || Math.abs(horizontalDistance) <= Math.abs(verticalDistance)) {
        return;
      }

      showHeroSlide(currentHeroIndex + (horizontalDistance > 0 ? 1 : -1));
      startHeroAuto();
    },
    { passive: true }
  );
  window.addEventListener("resize", () => window.requestAnimationFrame(fitHeroTitle));
})();
