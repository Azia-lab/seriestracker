(function () {
  "use strict";

  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const cardSelector = [
    ".watch-card",
    ".poster-card",
    ".search-result-card",
    ".my-list-card",
    ".collection-card",
  ].join(",");
  const posterSurfaceSelector = [
    ".watch-poster",
    ".vertical-poster",
    ".search-result-poster",
    ".my-list-poster",
    ".mini-search-poster",
    ".series-poster-art",
  ].join(",");
  const posterImageSelector = [
    "[data-poster-image]",
    ".watch-poster img",
    ".vertical-poster img",
    ".search-result-poster img",
    ".my-list-poster img",
    ".mini-search-poster img",
    ".series-poster-art img",
  ].join(",");
  const skeletonHosts = [];
  const preparedProgressBars = [];
  let contentReady = false;
  let progressAnimated = false;

  function waitForPageReady() {
    const ready =
      document.readyState === "loading"
        ? new Promise((resolve) => document.addEventListener("DOMContentLoaded", resolve, { once: true }))
        : Promise.resolve();
    const minimumDelay = new Promise((resolve) => window.setTimeout(resolve, 55));

    return Promise.all([ready, minimumDelay]);
  }

  function getSkeletonType(container) {
    if (container.matches("#watchingSeries, .collection-watch-grid")) {
      return "watch";
    }

    if (container.matches("#myListGrid, #favoriteGrid")) {
      return "overlay";
    }

    return "poster";
  }

  function createSkeletonCard(type) {
    const card = document.createElement("span");
    card.className = `ux-skeleton-card ux-skeleton-card--${type}`;
    card.setAttribute("aria-hidden", "true");
    card.innerHTML = `
      <span class="ux-skeleton-media"></span>
      <span class="ux-skeleton-copy">
        <span class="ux-skeleton-line ux-skeleton-line--wide"></span>
        <span class="ux-skeleton-line ux-skeleton-line--short"></span>
      </span>
    `;
    return card;
  }

  function createGridSkeleton(container) {
    const cards = Array.from(container.children).filter((child) => child.matches(cardSelector));

    if (!cards.length) {
      return;
    }

    const layer = document.createElement("div");
    const type = getSkeletonType(container);
    layer.className = "ux-skeleton-layer ux-skeleton-grid";
    cards.forEach(() => layer.appendChild(createSkeletonCard(type)));

    container.classList.add("ux-skeleton-host", "is-ux-loading");
    container.setAttribute("aria-busy", "true");
    container.appendChild(layer);
    skeletonHosts.push({ host: container, layer, cards });
  }

  function createDetailsSkeleton(hero) {
    if (!hero) {
      return;
    }

    const layer = document.createElement("div");
    layer.className = "ux-skeleton-layer ux-details-skeleton";
    layer.setAttribute("aria-hidden", "true");
    layer.innerHTML = `
      <span class="ux-details-skeleton-poster"></span>
      <span class="ux-details-skeleton-copy">
        <span class="ux-skeleton-line ux-skeleton-line--tag"></span>
        <span class="ux-skeleton-line ux-skeleton-line--title"></span>
        <span class="ux-skeleton-line ux-skeleton-line--meta"></span>
        <span class="ux-skeleton-line ux-skeleton-line--paragraph"></span>
        <span class="ux-skeleton-line ux-skeleton-line--paragraph-short"></span>
        <span class="ux-details-skeleton-actions">
          <span></span>
          <span></span>
        </span>
      </span>
    `;

    hero.classList.add("ux-skeleton-host", "is-ux-loading");
    hero.setAttribute("aria-busy", "true");
    hero.appendChild(layer);
    skeletonHosts.push({ host: hero, layer, cards: [] });
  }

  function createHeroSkeleton(hero) {
    if (!hero) {
      return;
    }

    const layer = document.createElement("div");
    layer.className = "ux-skeleton-layer ux-hero-skeleton";
    layer.setAttribute("aria-hidden", "true");
    layer.innerHTML = `
      <span class="ux-hero-skeleton-copy">
        <span class="ux-skeleton-line ux-skeleton-line--hero-title"></span>
        <span class="ux-skeleton-line ux-skeleton-line--meta"></span>
        <span class="ux-skeleton-line ux-skeleton-line--paragraph"></span>
        <span class="ux-skeleton-line ux-skeleton-line--paragraph-short"></span>
        <span class="ux-details-skeleton-actions">
          <span></span>
          <span></span>
        </span>
      </span>
      <span class="ux-hero-skeleton-dots">
        <span></span>
        <span></span>
        <span></span>
      </span>
    `;

    hero.classList.add("ux-skeleton-host", "is-ux-loading");
    hero.setAttribute("aria-busy", "true");
    hero.appendChild(layer);
    skeletonHosts.push({ host: hero, layer, cards: [] });
  }

  function prepareSkeletons() {
    if (reducedMotion) {
      return;
    }

    document
      .querySelectorAll("#watchingSeries, #popularSeries, #topRatedSeries, #searchResults, #myListGrid, #favoriteGrid, #collectionGrid")
      .forEach(createGridSkeleton);
    createHeroSkeleton(document.querySelector(".hero"));
    createDetailsSkeleton(document.querySelector(".details-hero"));
  }

  function finishSkeletons() {
    skeletonHosts.forEach(({ host, layer }) => {
      host.classList.remove("is-ux-loading");
      host.removeAttribute("aria-busy");
      layer.classList.add("is-hiding");
      window.setTimeout(() => layer.remove(), 90);
    });
  }

  function prepareProgressBars() {
    if (reducedMotion) {
      return;
    }

    document.querySelectorAll("[data-progress-bar]").forEach((bar) => {
      const targetWidth = bar.style.width || "0%";
      bar.dataset.uxProgressTarget = targetWidth;
      bar.style.transition = "none";
      bar.style.width = "0%";
      preparedProgressBars.push(bar);
    });
  }

  function animateProgressBars() {
    if (progressAnimated) {
      return;
    }

    progressAnimated = true;
    preparedProgressBars.forEach((bar, index) => {
      const targetWidth = bar.dataset.uxProgressTarget || "0%";
      window.setTimeout(() => {
        bar.style.removeProperty("transition");
        bar.style.width = targetWidth;
      }, 80 + index * 90);
    });
  }

  function animateProgressBarsAfterScroll(seasonsSection) {
    const progressTarget = seasonsSection.querySelector(".season-progress-track") || seasonsSection;
    let targetInView = false;
    let hasScrolledDown = false;
    let lastScrollY = window.scrollY;

    const observer = new IntersectionObserver(
      (entries) => {
        targetInView = entries.some((entry) => entry.isIntersecting);
        tryAnimate();
      },
      { threshold: 0.4, rootMargin: "0px 0px -8%" }
    );

    function cleanup() {
      observer.disconnect();
      window.removeEventListener("scroll", handleScroll);
    }

    function tryAnimate() {
      if (!targetInView || !hasScrolledDown || progressAnimated) {
        return;
      }

      animateProgressBars();
      cleanup();
    }

    function handleScroll() {
      const currentScrollY = window.scrollY;
      if (currentScrollY > lastScrollY) {
        hasScrolledDown = true;
      }
      lastScrollY = currentScrollY;
      tryAnimate();
    }

    observer.observe(progressTarget);
    window.addEventListener("scroll", handleScroll, { passive: true });
  }

  function animateCards(cards, { scrollReveal = false } = {}) {
    const staggerStep = scrollReveal ? 65 : 35;

    cards.forEach((card, index) => {
      if (card.classList.contains("ux-card-enter")) {
        return;
      }

      card.style.setProperty("--ux-delay", `${Math.min(index, 8) * staggerStep}ms`);
      card.classList.toggle("ux-card-enter--scroll", scrollReveal);
      card.classList.add("ux-card-enter");
      card.addEventListener(
        "animationend",
        () => {
          card.classList.remove("ux-card-enter");
          card.classList.remove("ux-card-enter--scroll");
          card.style.removeProperty("--ux-delay");
        },
        { once: true }
      );
    });
  }

  function setupHomeScrollReveal() {
    const sections = Array.from(document.querySelectorAll(".page-shell > .content-section"));

    if (!sections.length || reducedMotion || !("IntersectionObserver" in window)) {
      sections.forEach((section) => section.classList.add("is-ux-revealed"));
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) {
            return;
          }

          const section = entry.target;
          section.classList.add("is-ux-revealed");
          animateCards(Array.from(section.querySelectorAll(cardSelector)), { scrollReveal: true });
          observer.unobserve(section);
        });
      },
      { threshold: 0.08, rootMargin: "0px 0px -7%" }
    );

    sections.forEach((section) => {
      section.classList.add("ux-scroll-reveal");
      observer.observe(section);
    });
  }

  function revealDetailsContent() {
    const detailItems = Array.from(
      document.querySelectorAll(
        ".details-hero .series-poster, .details-hero .details-kicker, .details-hero .series-info h1, .details-hero .details-meta, .details-hero .genre-list, .details-hero .streaming-network-list, .details-hero .series-description, .details-hero .details-actions"
      )
    );

    let delayIndex = 0;
    detailItems.forEach((item) => {
      item.style.setProperty("--ux-detail-delay", `${45 + delayIndex * 50}ms`);
      item.classList.add("ux-detail-enter");
      if (!item.classList.contains("streaming-network-list")) {
        delayIndex += 1;
      }
    });

    const seasonsSection = document.querySelector(".seasons-section");
    if (!seasonsSection) {
      animateProgressBars();
      return;
    }

    if (reducedMotion || !("IntersectionObserver" in window)) {
      seasonsSection.classList.add("is-ux-revealed");
      animateProgressBars();
      return;
    }

    seasonsSection.classList.add("ux-scroll-reveal");
    animateProgressBarsAfterScroll(seasonsSection);
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) {
          return;
        }

        seasonsSection.classList.add("is-ux-revealed");
        animateCards(Array.from(seasonsSection.querySelectorAll(".season-card")), { scrollReveal: true });
        observer.disconnect();
      },
      { threshold: 0.06, rootMargin: "0px 0px -6%" }
    );
    observer.observe(seasonsSection);
  }

  function revealPageContent() {
    contentReady = true;
    finishSkeletons();

    const homeSections = document.querySelectorAll(".page-shell > .content-section");
    if (homeSections.length) {
      setupHomeScrollReveal();
    } else {
      skeletonHosts.forEach(({ cards }) => animateCards(cards));
    }

    revealDetailsContent();
    document.body.classList.add("is-ux-ready");
    window.dispatchEvent(new CustomEvent("seriestracker:content-ready"));
  }

  function markPosterSurface(surface) {
    if (surface.dataset.uxMediaBound) {
      return;
    }

    surface.dataset.uxMediaBound = "true";
    surface.classList.add("ux-poster-surface");
    window.requestAnimationFrame(() => surface.classList.add("is-ux-media-ready"));
  }

  function markPosterImage(image) {
    if (image.dataset.uxImageBound) {
      return;
    }

    image.dataset.uxImageBound = "true";
    image.classList.add("ux-poster-image");
    image.decoding = "async";
    if (!image.closest(".details-hero")) {
      image.loading = "lazy";
    }

    const showImage = () => image.classList.add("is-ux-image-ready");
    const useFallback = () => {
      if (image.dataset.uxFallbackApplied) {
        showImage();
        return;
      }

      image.dataset.uxFallbackApplied = "true";
      image.classList.add("is-ux-fallback");
      image.src = "logo/series.png";
    };

    image.addEventListener("load", showImage);
    image.addEventListener("error", useFallback);

    if (image.complete) {
      if (image.naturalWidth > 0) {
        window.requestAnimationFrame(showImage);
      } else {
        useFallback();
      }
    }
  }

  function prepareMedia(root = document) {
    if (root.matches?.(posterSurfaceSelector)) {
      markPosterSurface(root);
    }
    if (root.matches?.(posterImageSelector)) {
      markPosterImage(root);
    }

    root.querySelectorAll?.(posterSurfaceSelector).forEach(markPosterSurface);
    root.querySelectorAll?.(posterImageSelector).forEach(markPosterImage);
  }

  function observeDynamicContent() {
    const observer = new MutationObserver((records) => {
      const addedCards = [];

      records.forEach((record) => {
        record.addedNodes.forEach((node) => {
          if (!(node instanceof Element) || node.classList.contains("ux-skeleton-layer")) {
            return;
          }

          prepareMedia(node);

          if (!contentReady || reducedMotion) {
            return;
          }

          if (node.matches(cardSelector)) {
            addedCards.push(node);
          }
          node.querySelectorAll?.(cardSelector).forEach((card) => addedCards.push(card));
        });
      });

      animateCards(addedCards);
    });

    observer.observe(document.body, { childList: true, subtree: true });
  }

  function isTransitionLink(link, event) {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey ||
      link.target === "_blank" ||
      link.hasAttribute("download")
    ) {
      return false;
    }

    const href = link.getAttribute("href");
    if (!href || href === "#" || href.startsWith("mailto:") || href.startsWith("tel:")) {
      return false;
    }

    const destination = new URL(link.href, window.location.href);
    if (destination.origin !== window.location.origin) {
      return false;
    }

    const sameDocument =
      destination.pathname === window.location.pathname &&
      destination.search === window.location.search &&
      destination.hash;
    return !sameDocument;
  }

  function setupPageTransitions() {
    document.addEventListener("click", (event) => {
      const link = event.target.closest("a[href]");
      if (!link || !isTransitionLink(link, event) || reducedMotion) {
        return;
      }

      event.preventDefault();
      document.body.classList.add("is-ux-leaving");
      window.setTimeout(() => window.location.assign(link.href), 90);
    });

    window.addEventListener("pageshow", () => {
      document.body.classList.remove("is-ux-leaving");
    });
  }

  prepareMedia();
  prepareProgressBars();
  prepareSkeletons();
  observeDynamicContent();
  setupPageTransitions();

  if (reducedMotion) {
    contentReady = true;
    document.body.classList.add("is-ux-ready");
    window.dispatchEvent(new CustomEvent("seriestracker:content-ready"));
  } else {
    waitForPageReady().then(revealPageContent);
  }
})();
