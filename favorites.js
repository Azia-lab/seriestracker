(function () {
  "use strict";

  const grid = document.querySelector("#favoriteGrid");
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

  function formatRating(value) {
    const rating = Number(value);
    return Number.isFinite(rating) && rating > 0 ? rating.toFixed(1) : "—";
  }

  function getYear(firstAirDate) {
    return /^\d{4}/.test(firstAirDate || "") ? firstAirDate.slice(0, 4) : "غير محدد";
  }

  function renderLoading() {
    if (!grid) return;
    grid.innerHTML = '<p class="search-empty-state tmdb-inline-loading"><span aria-hidden="true"></span>جارٍ تحميل المفضلة...</p>';
  }

  function renderEmptyState() {
    if (!grid) return;
    const state = document.createElement("div");
    state.className = "search-empty-state favorites-empty-state";
    state.innerHTML = '<img src="logo/heartw.png" alt="" /><p>لم تقم بإضافة أي مسلسل إلى المفضلة بعد.</p>';
    grid.replaceChildren(state);
  }

  function renderError() {
    if (!grid) return;
    const state = document.createElement("p");
    state.className = "search-empty-state";
    state.textContent = "تعذر تحميل المفضلة حاليًا. حاول مرة أخرى.";
    grid.replaceChildren(state);
  }

  function createFavoriteCard(favorite) {
    const card = document.createElement("article");
    const link = document.createElement("a");
    const poster = tmdb.buildImageUrl(favorite.posterPath, "w500") || tmdb.placeholderImage;
    const rating = formatRating(favorite.voteAverage);
    const year = getYear(favorite.firstAirDate);

    card.className = "my-list-card";
    link.className = "series-card-link series-card-content-link";
    link.href = tmdb.getDetailsUrl(favorite.tvId);
    link.setAttribute("aria-label", `عرض تفاصيل ${favorite.title}`);
    link.innerHTML = `
      <div class="my-list-poster">
        <img class="tmdb-poster-image" src="${escapeHTML(poster)}" alt="" loading="lazy" data-poster-image />
        <span class="my-list-score">${escapeHTML(rating)}</span>
        <div class="my-list-card-info">
          <h2>${escapeHTML(favorite.title)}</h2>
          <div class="my-list-meta"><span>${escapeHTML(year)}</span><span>★ ${escapeHTML(rating)}</span></div>
        </div>
      </div>
    `;
    card.appendChild(link);
    return card;
  }

  function renderFavorites(favorites) {
    if (!grid) return;
    if (!favorites.length) {
      renderEmptyState();
      return;
    }

    const fragment = document.createDocumentFragment();
    favorites.forEach((favorite) => fragment.appendChild(createFavoriteCard(favorite)));
    grid.replaceChildren(fragment);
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

  renderLoading();
  window.addEventListener("seriestracker:favorites-loading", renderLoading);
  window.addEventListener("seriestracker:favorites-ready", (event) => {
    if (event.detail?.error) renderError();
    else renderFavorites(event.detail?.favorites || []);
  });
  window.addEventListener("seriestracker:favorites-changed", (event) => {
    renderFavorites(event.detail?.favorites || []);
  });
  window.addEventListener("seriestracker:favorites-error", (event) => {
    renderFavorites(event.detail?.favorites || []);
  });
  openLoginButtons.forEach((button) => button.addEventListener("click", openModal));
  closeLoginButton?.addEventListener("click", closeModal);
  loginForm?.addEventListener("submit", (event) => event.preventDefault());
  menuToggle?.addEventListener("click", () => {
    const isOpen = mainNav?.classList.toggle("open") || false;
    menuToggle.setAttribute("aria-expanded", String(isOpen));
  });
})();
