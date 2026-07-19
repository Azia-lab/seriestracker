(function () {
  "use strict";

  const collectionPage = document.querySelector("[data-collection]");
  const collectionGrid = document.querySelector("#collectionGrid");
  const modal = document.querySelector("[data-login-modal]");
  const openLoginButtons = document.querySelectorAll("[data-open-login]");
  const closeLoginButton = document.querySelector("[data-close-login]");
  const loginForm = document.querySelector(".login-form");
  const menuToggle = document.querySelector(".menu-toggle");
  const mainNav = document.querySelector(".main-nav");
  const tmdb = window.SeriesTrackerTMDB;

  function escapeHTML(value) {
    return String(value ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#039;");
  }

  function createPopularCard(series) {
    const card = document.createElement("article");
    const link = document.createElement("a");
    const poster = series.posterUrl || tmdb.placeholderImage;
    card.className = "collection-card collection-poster-card";
    link.className = "series-card-link series-card-content-link";
    link.href = tmdb.getDetailsUrl(series.id);
    link.setAttribute("aria-label", `عرض تفاصيل ${series.name}`);
    link.innerHTML = `
      <span class="score">${escapeHTML(series.rating)}</span>
      <div class="vertical-poster">
        <img class="tmdb-poster-image" src="${escapeHTML(poster)}" alt="" data-poster-image />
        <span class="poster-title">${escapeHTML(series.name)}</span>
      </div>
      <div class="card-info"><h3>${escapeHTML(series.name)}</h3><p>${escapeHTML(series.year)}</p></div>
    `;
    card.appendChild(link);
    return card;
  }

  function renderCards(seriesList, createCard) {
    const fragment = document.createDocumentFragment();
    seriesList.forEach((series) => fragment.appendChild(createCard(series)));
    collectionGrid.replaceChildren(fragment);
  }

  async function renderCollection() {
    if (collectionPage?.dataset.collection === "watching") {
      return;
    }

    collectionGrid.innerHTML = '<p class="search-empty-state tmdb-inline-loading"><span aria-hidden="true"></span>جارٍ تحميل المسلسلات...</p>';
    try {
      const response = await tmdb.getPopularTV();
      renderCards(response.results, createPopularCard);
    } catch (error) {
      collectionGrid.innerHTML = `<p class="search-empty-state">${escapeHTML(tmdb.getErrorMessage(error))}</p>`;
    }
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

  void renderCollection();
  openLoginButtons.forEach((button) => button.addEventListener("click", openModal));
  closeLoginButton?.addEventListener("click", closeModal);
  loginForm?.addEventListener("submit", (event) => event.preventDefault());
  menuToggle?.addEventListener("click", () => {
    const isOpen = mainNav?.classList.toggle("open") || false;
    menuToggle.setAttribute("aria-expanded", String(isOpen));
  });
})();
