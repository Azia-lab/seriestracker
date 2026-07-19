import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/12.15.0/firebase-auth.js";
import { getAppUser } from "./auth-user-state.js";
import { auth } from "./firebase-config.js";
import { addToMyList, getMyList, removeFromMyList } from "./firebase-my-list.js";

const MY_LIST_CARD_SELECTOR = "[data-my-list-series]";
const myListCache = new Map();
const pendingTvIds = new Set();
const buttonSeries = new WeakMap();
const boundButtons = new WeakSet();
let currentUser = null;
let myListReady = false;
let activeLoad = 0;
let toastTimer = 0;

function normalizeSeries(series) {
  const tvId = Number(series?.tvId ?? series?.id);
  if (!Number.isInteger(tvId) || tvId <= 0) return null;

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

function getAddedAtTime(series) {
  if (typeof series?.addedAt?.toMillis === "function") return series.addedAt.toMillis();
  if (series?.addedAt instanceof Date) return series.addedAt.getTime();
  return 0;
}

function getMyListSnapshot() {
  return [...myListCache.values()].sort((first, second) => getAddedAtTime(second) - getAddedAtTime(first));
}

function dispatchMyListEvent(name, detail = {}) {
  window.dispatchEvent(
    new CustomEvent(name, {
      detail: {
        items: getMyListSnapshot(),
        user: currentUser,
        ...detail,
      },
    })
  );
}

function createControllerError(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}

function waitForPendingTvId(tvId) {
  if (!pendingTvIds.has(tvId)) return Promise.resolve();

  return new Promise((resolve) => {
    let timeoutId = 0;
    const handleSettled = (event) => {
      if (Number(event.detail?.tvId) !== tvId) return;
      window.clearTimeout(timeoutId);
      window.removeEventListener("seriestracker:my-list-settled", handleSettled);
      resolve();
    };

    timeoutId = window.setTimeout(() => {
      window.removeEventListener("seriestracker:my-list-settled", handleSettled);
      resolve();
    }, 12000);
    window.addEventListener("seriestracker:my-list-settled", handleSettled);
  });
}

function showToast(message, type = "success") {
  let toast = document.querySelector("[data-my-list-toast]");
  if (!toast) {
    toast = document.createElement("div");
    toast.className = "auth-toast";
    toast.dataset.myListToast = "";
    toast.setAttribute("role", "status");
    toast.setAttribute("aria-live", "polite");
    toast.setAttribute("aria-atomic", "true");
    toast.innerHTML = '<span class="auth-toast-mark" aria-hidden="true"></span><span data-my-list-toast-message></span>';
    document.body.appendChild(toast);
  }

  toast.querySelector("[data-my-list-toast-message]").textContent = message;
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
  const validTvId = Number.isInteger(tvId) && tvId > 0;
  const isActive = validTvId && myListCache.has(tvId);
  const isPending = validTvId && pendingTvIds.has(tvId);
  const isReady = myListReady && validTvId;
  const icon = button.querySelector("img");
  const label = button.querySelector("span");
  const defaultIcon = button.dataset.myListDefaultIcon || "logo/plusw.png";
  const activeIcon = button.dataset.myListActiveIcon || "logo/check.png";
  const defaultLabel = button.dataset.myListLabel || "إضافة إلى قائمتي";
  const activeLabel = button.dataset.myListActiveLabel || "في قائمتي";

  button.classList.toggle("is-active", isActive);
  button.classList.toggle("is-added", isActive);
  button.classList.toggle("is-pending", isPending);
  button.classList.toggle("is-my-list-ready", isReady);
  button.disabled = isPending || !isReady;
  button.setAttribute("aria-pressed", String(isActive));
  button.setAttribute("aria-label", isActive ? "إزالة من قائمتي" : "إضافة إلى قائمتي");
  if (isPending || !isReady) button.setAttribute("aria-busy", "true");
  else button.removeAttribute("aria-busy");
  if (icon) icon.src = isActive ? activeIcon : defaultIcon;
  if (label && button.matches("[data-my-list-action]")) {
    label.textContent = isActive ? activeLabel : defaultLabel;
  }
}

function updateAllButtons(tvId = null) {
  document.querySelectorAll("[data-my-list-button]").forEach((button) => {
    if (tvId === null || Number(button.dataset.tvId) === Number(tvId)) updateButton(button);
  });
}

async function toggleMyList(button, series) {
  if (!currentUser) {
    openLoginModal();
    return;
  }
  if (!myListReady || pendingTvIds.has(series.tvId)) return;

  const uid = currentUser.uid;
  const wasInMyList = myListCache.has(series.tvId);
  const previousSeries = myListCache.get(series.tvId) || null;
  pendingTvIds.add(series.tvId);

  if (wasInMyList) myListCache.delete(series.tvId);
  else myListCache.set(series.tvId, { ...series, addedAt: new Date() });
  updateAllButtons(series.tvId);
  dispatchMyListEvent("seriestracker:my-list-changed", { tvId: series.tvId, optimistic: true });

  try {
    if (wasInMyList) {
      await removeFromMyList(uid, series.tvId);
    } else {
      await addToMyList(uid, series);
    }

    if (auth.currentUser?.uid !== uid) return;
    showToast(wasInMyList ? "تمت إزالة المسلسل من قائمتي." : "تمت إضافة المسلسل إلى قائمتي.");
  } catch (error) {
    if (auth.currentUser?.uid === uid) {
      if (wasInMyList && previousSeries) myListCache.set(series.tvId, previousSeries);
      else myListCache.delete(series.tvId);
      updateAllButtons(series.tvId);
      dispatchMyListEvent("seriestracker:my-list-error", { error, tvId: series.tvId });
      showToast("تعذر تحديث قائمتي. حاول مرة أخرى.", "error");
    }
    console.error("Could not update the user's TV list.", error);
  } finally {
    pendingTvIds.delete(series.tvId);
    updateAllButtons(series.tvId);
    dispatchMyListEvent("seriestracker:my-list-settled", { tvId: series.tvId });
  }
}

async function ensureInMyList(series, options = {}) {
  const normalizedSeries = normalizeSeries(series);
  if (!normalizedSeries) {
    throw createControllerError("my-list/invalid-series", "A valid TV series is required.");
  }
  if (!currentUser) {
    throw createControllerError("my-list/auth-required", "A signed-in user is required.");
  }
  if (!myListReady) {
    throw createControllerError("my-list/not-ready", "The user's TV list is still loading.");
  }

  await waitForPendingTvId(normalizedSeries.tvId);
  if (myListCache.has(normalizedSeries.tvId)) {
    return { added: false, item: myListCache.get(normalizedSeries.tvId) };
  }

  const uid = currentUser.uid;
  pendingTvIds.add(normalizedSeries.tvId);
  updateAllButtons(normalizedSeries.tvId);

  try {
    await addToMyList(uid, normalizedSeries);
    if (auth.currentUser?.uid !== uid) {
      throw createControllerError("my-list/auth-changed", "The active user changed during the request.");
    }

    const item = { ...normalizedSeries, addedAt: new Date() };
    myListCache.set(normalizedSeries.tvId, item);
    updateAllButtons(normalizedSeries.tvId);
    dispatchMyListEvent("seriestracker:my-list-changed", {
      tvId: normalizedSeries.tvId,
      source: options.source || "ensure",
    });
    if (!options.silent) showToast("تمت إضافة المسلسل إلى قائمتي.");
    return { added: true, item };
  } catch (error) {
    if (auth.currentUser?.uid === uid) {
      myListCache.delete(normalizedSeries.tvId);
      updateAllButtons(normalizedSeries.tvId);
      dispatchMyListEvent("seriestracker:my-list-error", { error, tvId: normalizedSeries.tvId });
    }
    console.error("Could not ensure that the TV series is in the user's list.", error);
    throw error;
  } finally {
    pendingTvIds.delete(normalizedSeries.tvId);
    updateAllButtons(normalizedSeries.tvId);
    dispatchMyListEvent("seriestracker:my-list-settled", { tvId: normalizedSeries.tvId });
  }
}

function registerMyListButton(button, series) {
  if (!(button instanceof HTMLButtonElement)) return false;
  const normalizedSeries = normalizeSeries(series);
  if (!normalizedSeries) return false;

  const icon = button.querySelector("img");
  const label = button.querySelector("span");
  button.dataset.myListButton = "";
  button.dataset.tvId = String(normalizedSeries.tvId);
  button.dataset.myListDefaultIcon ||= icon?.getAttribute("src") || "logo/plusw.png";
  button.dataset.myListActiveIcon ||= button.dataset.activeIcon || "logo/check.png";
  button.dataset.myListLabel ||= button.dataset.label || label?.textContent?.trim() || "إضافة إلى قائمتي";
  button.dataset.myListActiveLabel ||= button.dataset.activeLabel || "في قائمتي";
  buttonSeries.set(button, normalizedSeries);

  if (!boundButtons.has(button)) {
    boundButtons.add(button);
    button.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      const currentSeries = buttonSeries.get(button);
      if (currentSeries) void toggleMyList(button, currentSeries);
    });
  }

  updateButton(button);
  return true;
}

function decorateMyListCard(card) {
  if (!(card instanceof HTMLElement) || card.querySelector(":scope > [data-my-list-button]")) return;
  const series = normalizeSeries(card.myListSeriesData);
  if (!series) return;

  const button = document.createElement("button");
  button.className = "series-favorite-btn series-my-list-btn";
  button.type = "button";
  button.setAttribute("aria-pressed", "true");
  button.innerHTML = '<img src="logo/plusw.png" alt="" />';
  card.appendChild(button);
  registerMyListButton(button, series);
}

function scanMyListCards(root = document) {
  if (root instanceof Element && root.matches(MY_LIST_CARD_SELECTOR)) decorateMyListCard(root);
  root.querySelectorAll?.(MY_LIST_CARD_SELECTOR).forEach(decorateMyListCard);
}

const cardObserver = new MutationObserver((mutations) => {
  mutations.forEach((mutation) => {
    mutation.addedNodes.forEach((node) => {
      if (node instanceof Element) scanMyListCards(node);
    });
  });
});

scanMyListCards();
cardObserver.observe(document.body, { childList: true, subtree: true });

onAuthStateChanged(auth, async (firebaseUser) => {
  const user = getAppUser(firebaseUser);
  const loadId = ++activeLoad;
  currentUser = user;
  myListReady = false;
  myListCache.clear();
  pendingTvIds.clear();
  updateAllButtons();
  dispatchMyListEvent("seriestracker:my-list-loading");

  if (!user) {
    myListReady = true;
    updateAllButtons();
    dispatchMyListEvent("seriestracker:my-list-ready");
    return;
  }

  try {
    const items = await getMyList(user.uid);
    if (loadId !== activeLoad || auth.currentUser?.uid !== user.uid) return;
    items.forEach((series) => myListCache.set(series.tvId, series));
    myListReady = true;
    updateAllButtons();
    dispatchMyListEvent("seriestracker:my-list-ready");
  } catch (error) {
    if (loadId !== activeLoad) return;
    myListReady = true;
    updateAllButtons();
    console.error("Could not load the user's TV list.", error);
    showToast("تعذر تحميل قائمتي حاليًا.", "error");
    dispatchMyListEvent("seriestracker:my-list-ready", { error });
  }
});

window.SeriesTrackerMyList = Object.freeze({
  ensureInMyList,
  getAll: getMyListSnapshot,
  getUser: () => currentUser,
  isInMyList: (tvId) => myListCache.has(Number(tvId)),
  isReady: () => myListReady,
  registerButton: registerMyListButton,
});

window.dispatchEvent(new CustomEvent("seriestracker:my-list-controller-ready"));
