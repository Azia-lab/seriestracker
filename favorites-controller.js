import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/12.15.0/firebase-auth.js";
import { getAppUser } from "./auth-user-state.js";
import { auth } from "./firebase-config.js";
import { addFavorite, getFavorites, removeFavorite } from "./firebase-favorites.js";

const favoriteCache = new Map();
const pendingTvIds = new Set();
const favoriteButtonSeries = new WeakMap();
const boundFavoriteButtons = new WeakSet();
let currentUser = null;
let favoritesReady = false;
let activeLoad = 0;
let toastTimer = 0;

function normalizeSeries(series) {
  const tvId = Number(series?.tvId ?? series?.id);
  if (!Number.isInteger(tvId) || tvId <= 0) {
    return null;
  }

  return {
    tvId,
    title: String(series?.title ?? series?.name ?? "Untitled TV Show").trim() || "Untitled TV Show",
    posterPath: typeof series?.posterPath === "string" && series.posterPath ? series.posterPath : null,
    backdropPath: typeof series?.backdropPath === "string" && series.backdropPath ? series.backdropPath : null,
    voteAverage: Number(series?.voteAverage ?? series?.ratingValue ?? series?.rating) || 0,
    firstAirDate: typeof series?.firstAirDate === "string" && series.firstAirDate ? series.firstAirDate : null,
    addedAt: series?.addedAt || null,
  };
}

function getAddedAtTime(favorite) {
  if (typeof favorite?.addedAt?.toMillis === "function") return favorite.addedAt.toMillis();
  if (favorite?.addedAt instanceof Date) return favorite.addedAt.getTime();
  return 0;
}

function getFavoriteSnapshot() {
  return [...favoriteCache.values()].sort((first, second) => getAddedAtTime(second) - getAddedAtTime(first));
}

function dispatchFavoritesEvent(name, detail = {}) {
  window.dispatchEvent(
    new CustomEvent(name, {
      detail: {
        favorites: getFavoriteSnapshot(),
        user: currentUser,
        ...detail,
      },
    })
  );
}

function showToast(message, type = "success") {
  let toast = document.querySelector("[data-favorites-toast]");
  if (!toast) {
    toast = document.createElement("div");
    toast.className = "auth-toast";
    toast.dataset.favoritesToast = "";
    toast.setAttribute("role", "status");
    toast.setAttribute("aria-live", "polite");
    toast.setAttribute("aria-atomic", "true");
    toast.innerHTML = '<span class="auth-toast-mark" aria-hidden="true"></span><span data-favorites-toast-message></span>';
    document.body.appendChild(toast);
  }

  toast.querySelector("[data-favorites-toast-message]").textContent = message;
  toast.classList.toggle("is-error", type === "error");
  toast.classList.remove("is-visible");
  window.clearTimeout(toastTimer);
  window.requestAnimationFrame(() => toast.classList.add("is-visible"));
  toastTimer = window.setTimeout(() => toast.classList.remove("is-visible"), 3200);
}

function openLoginModal() {
  const loginButton = document.querySelector("[data-open-login]");
  if (loginButton) {
    loginButton.click();
    return;
  }

  const modal = document.querySelector("[data-login-modal]");
  modal?.classList.add("open");
  modal?.setAttribute("aria-hidden", "false");
  document.body.classList.add("modal-open");
}

function updateButton(button) {
  const tvId = Number(button.dataset.tvId);
  const isActive = favoriteCache.has(tvId);
  const isPending = pendingTvIds.has(tvId);
  const isReady = favoritesReady && Number.isInteger(tvId) && tvId > 0;
  const icon = button.querySelector("img");
  const label = button.querySelector("span");
  const defaultIcon = button.dataset.favoriteDefaultIcon || "logo/heartw.png";
  const activeIcon = button.dataset.favoriteActiveIcon || "logo/heartred.png";
  const defaultLabel = button.dataset.favoriteLabel || "إضافة إلى المفضلة";
  const activeLabel = button.dataset.favoriteActiveLabel || "في المفضلة";

  button.classList.toggle("is-active", isActive);
  button.classList.toggle("is-pending", isPending);
  button.classList.toggle("is-favorites-ready", isReady);
  button.disabled = isPending || !isReady;
  button.setAttribute("aria-pressed", String(isActive));
  button.setAttribute("aria-label", isActive ? "إزالة من المفضلة" : "إضافة إلى المفضلة");
  if (isPending || !isReady) button.setAttribute("aria-busy", "true");
  else button.removeAttribute("aria-busy");
  if (icon) icon.src = isActive ? activeIcon : defaultIcon;
  if (label && button.matches("[data-favorite-action]")) {
    label.textContent = isActive ? activeLabel : defaultLabel;
  }
}

function updateAllButtons(tvId = null) {
  document.querySelectorAll("[data-favorite-button]").forEach((button) => {
    if (tvId === null || Number(button.dataset.tvId) === Number(tvId)) updateButton(button);
  });
}

async function toggleFavorite(button, series) {
  if (!currentUser) {
    openLoginModal();
    return;
  }
  if (!favoritesReady || pendingTvIds.has(series.tvId)) return;

  const wasFavorite = favoriteCache.has(series.tvId);
  const previousFavorite = favoriteCache.get(series.tvId) || null;
  pendingTvIds.add(series.tvId);

  if (wasFavorite) favoriteCache.delete(series.tvId);
  else favoriteCache.set(series.tvId, { ...series, addedAt: new Date() });
  updateAllButtons(series.tvId);

  try {
    if (wasFavorite) {
      await removeFavorite(currentUser.uid, series.tvId);
      showToast("تمت إزالة المسلسل من المفضلة.");
    } else {
      await addFavorite(currentUser.uid, series);
      showToast("تمت إضافة المسلسل إلى المفضلة.");
    }
    dispatchFavoritesEvent("seriestracker:favorites-changed", { tvId: series.tvId });
  } catch (error) {
    if (wasFavorite && previousFavorite) favoriteCache.set(series.tvId, previousFavorite);
    else favoriteCache.delete(series.tvId);
    console.error("Could not update the favorite series.", error);
    showToast("تعذر تحديث المفضلة. حاول مرة أخرى.", "error");
    dispatchFavoritesEvent("seriestracker:favorites-error", { error });
  } finally {
    pendingTvIds.delete(series.tvId);
    updateAllButtons(series.tvId);
  }
}

function registerFavoriteButton(button, series) {
  if (!(button instanceof HTMLButtonElement)) return false;
  const normalizedSeries = normalizeSeries(series);
  if (!normalizedSeries) return false;

  const icon = button.querySelector("img");
  const label = button.querySelector("span");
  button.dataset.favoriteButton = "";
  button.dataset.tvId = String(normalizedSeries.tvId);
  button.dataset.favoriteDefaultIcon ||= icon?.getAttribute("src") || "logo/heartw.png";
  button.dataset.favoriteActiveIcon ||= button.dataset.activeIcon || "logo/heartred.png";
  button.dataset.favoriteLabel ||= button.dataset.label || label?.textContent?.trim() || "إضافة إلى المفضلة";
  button.dataset.favoriteActiveLabel ||= button.dataset.activeLabel || "في المفضلة";
  favoriteButtonSeries.set(button, normalizedSeries);

  if (!boundFavoriteButtons.has(button)) {
    boundFavoriteButtons.add(button);
    button.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      const currentSeries = favoriteButtonSeries.get(button);
      if (currentSeries) void toggleFavorite(button, currentSeries);
    });
  }

  updateButton(button);
  return true;
}

onAuthStateChanged(auth, async (firebaseUser) => {
  const user = getAppUser(firebaseUser);
  const loadId = ++activeLoad;
  currentUser = user;
  favoritesReady = false;
  favoriteCache.clear();
  pendingTvIds.clear();
  updateAllButtons();
  dispatchFavoritesEvent("seriestracker:favorites-loading");

  if (!user) {
    favoritesReady = true;
    updateAllButtons();
    dispatchFavoritesEvent("seriestracker:favorites-ready");
    return;
  }

  try {
    const favorites = await getFavorites(user.uid);
    if (loadId !== activeLoad || auth.currentUser?.uid !== user.uid) return;
    favorites.forEach((favorite) => favoriteCache.set(favorite.tvId, favorite));
    favoritesReady = true;
    updateAllButtons();
    dispatchFavoritesEvent("seriestracker:favorites-ready");
  } catch (error) {
    if (loadId !== activeLoad) return;
    favoritesReady = true;
    updateAllButtons();
    console.error("Could not load favorite series.", error);
    showToast("تعذر تحميل المفضلة حاليًا.", "error");
    dispatchFavoritesEvent("seriestracker:favorites-ready", { error });
  }
});

window.SeriesTrackerFavorites = Object.freeze({
  getAll: getFavoriteSnapshot,
  isFavorite: (tvId) => favoriteCache.has(Number(tvId)),
  isReady: () => favoritesReady,
  registerButton: registerFavoriteButton,
});

window.dispatchEvent(new CustomEvent("seriestracker:favorites-controller-ready"));
