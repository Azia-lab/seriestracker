import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/12.15.0/firebase-auth.js";
import { getAppUser } from "./auth-user-state.js";
import { auth } from "./firebase-config.js";
import {
  createEpisodeKey,
  loadWatchProgress,
  setEpisodeWatchState,
  setSeasonWatchState,
} from "./firebase-watch-progress.js";

const watchedEpisodes = new Map();
const pendingEpisodeKeys = new Set();
const pendingSeasonNumbers = new Set();
const queuedEpisodeKeys = new Set();
const queuedSeasonNumbers = new Set();
const seasonEpisodeTotals = new Map();
let currentUser = null;
let authReady = false;
let progressReady = false;
let activeSeries = null;
let activeLoad = 0;
let toastTimer = 0;
let mutationQueue = Promise.resolve();

function normalizeInteger(value, minimum = 0) {
  const normalizedValue = Number(value);
  return Number.isInteger(normalizedValue) && normalizedValue >= minimum ? normalizedValue : null;
}

function normalizeOptionalText(value) {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function normalizeSeries(series) {
  const tvId = normalizeInteger(series?.tvId ?? series?.id, 1);
  if (tvId === null) return null;

  const title = String(series?.title ?? series?.name ?? "Untitled TV Show").trim() || "Untitled TV Show";
  const seasons = Array.isArray(series?.seasons)
    ? series.seasons.reduce((items, season) => {
        const seasonNumber = normalizeInteger(season?.number ?? season?.seasonNumber);
        const episodeCount = normalizeInteger(season?.episodeCount);
        if (seasonNumber !== null && episodeCount !== null && !items.some((item) => item.number === seasonNumber)) {
          items.push({ number: seasonNumber, episodeCount });
        }
        return items;
      }, [])
    : [];

  return {
    tvId,
    title,
    posterPath: normalizeOptionalText(series?.posterPath),
    backdropPath: normalizeOptionalText(series?.backdropPath),
    voteAverage: Number(series?.voteAverage ?? series?.ratingValue ?? series?.rating) || 0,
    firstAirDate: normalizeOptionalText(series?.firstAirDate),
    seasons,
  };
}

function normalizeEpisode(episode) {
  const seasonNumber = normalizeInteger(episode?.seasonNumber);
  const episodeNumber = normalizeInteger(episode?.episodeNumber ?? episode?.number, 1);
  if (seasonNumber === null || episodeNumber === null) return null;
  return {
    key: createEpisodeKey(seasonNumber, episodeNumber),
    seasonNumber,
    episodeNumber,
  };
}

function getWatchedEpisodeSnapshot() {
  return [...watchedEpisodes.values()].sort(
    (first, second) => first.seasonNumber - second.seasonNumber || first.episodeNumber - second.episodeNumber
  );
}

function isValidDisplayedEpisode(episode) {
  const episodeCount = seasonEpisodeTotals.get(episode.seasonNumber);
  return Number.isInteger(episodeCount) && episodeCount > 0 && episode.episodeNumber <= episodeCount;
}

function calculateSummary() {
  const displayedEpisodes = getWatchedEpisodeSnapshot().filter(isValidDisplayedEpisode);
  const totalEpisodes = [...seasonEpisodeTotals.values()].reduce((total, count) => total + count, 0);
  const totalWatchedEpisodes = Math.min(displayedEpisodes.length, totalEpisodes);
  const currentEpisode = displayedEpisodes.at(-1) || null;
  const isCompleted = totalEpisodes > 0 && totalWatchedEpisodes === totalEpisodes;
  const progressPercent = isCompleted
    ? 100
    : totalEpisodes
      ? Math.round((totalWatchedEpisodes / totalEpisodes) * 1000) / 10
      : 0;

  return {
    tvId: activeSeries?.tvId || null,
    title: activeSeries?.title || "Untitled TV Show",
    posterPath: activeSeries?.posterPath || null,
    backdropPath: activeSeries?.backdropPath || null,
    currentSeason: currentEpisode?.seasonNumber ?? null,
    currentEpisode: currentEpisode?.episodeNumber ?? null,
    totalWatchedEpisodes,
    totalEpisodes,
    progressPercent,
    isCompleted,
  };
}

function getSeasonProgress(seasonNumber) {
  const normalizedSeasonNumber = normalizeInteger(seasonNumber);
  const totalEpisodes = normalizedSeasonNumber === null ? 0 : seasonEpisodeTotals.get(normalizedSeasonNumber) || 0;
  const watchedCount = normalizedSeasonNumber === null
    ? 0
    : getWatchedEpisodeSnapshot().filter(
        (episode) => episode.seasonNumber === normalizedSeasonNumber && isValidDisplayedEpisode(episode)
      ).length;
  const isCompleted = totalEpisodes > 0 && watchedCount === totalEpisodes;
  return {
    seasonNumber: normalizedSeasonNumber,
    watchedCount,
    totalEpisodes,
    progressPercent: isCompleted ? 100 : totalEpisodes ? Math.round((watchedCount / totalEpisodes) * 1000) / 10 : 0,
    isCompleted,
  };
}

function dispatchProgressEvent(name, detail = {}) {
  window.dispatchEvent(
    new CustomEvent(name, {
      detail: {
        tvId: activeSeries?.tvId || null,
        user: currentUser,
        ready: progressReady,
        summary: calculateSummary(),
        episodes: getWatchedEpisodeSnapshot(),
        ...detail,
      },
    })
  );
}

function enqueueMutation(operation) {
  const result = mutationQueue.catch(() => undefined).then(operation);
  mutationQueue = result.catch(() => undefined);
  return result;
}

function showToast(message, type = "success") {
  let toast = document.querySelector("[data-watch-progress-toast]");
  if (!toast) {
    toast = document.createElement("div");
    toast.className = "auth-toast";
    toast.dataset.watchProgressToast = "";
    toast.setAttribute("role", "status");
    toast.setAttribute("aria-live", "polite");
    toast.setAttribute("aria-atomic", "true");
    toast.innerHTML = '<span class="auth-toast-mark" aria-hidden="true"></span><span data-watch-progress-toast-message></span>';
    document.body.appendChild(toast);
  }

  toast.querySelector("[data-watch-progress-toast-message]").textContent = message;
  toast.classList.toggle("is-error", type === "error");
  toast.classList.remove("is-visible");
  window.clearTimeout(toastTimer);
  window.requestAnimationFrame(() => toast.classList.add("is-visible"));
  toastTimer = window.setTimeout(() => toast.classList.remove("is-visible"), 3400);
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

function waitForMyListController(uid) {
  const isReadyForUser = () => {
    const controller = window.SeriesTrackerMyList;
    return Boolean(
      controller?.isReady?.() &&
      controller?.getUser?.()?.uid === uid &&
      typeof controller.ensureInMyList === "function"
    );
  };

  if (isReadyForUser()) return Promise.resolve(window.SeriesTrackerMyList);

  return new Promise((resolve, reject) => {
    let timeoutId = 0;
    const finish = () => {
      if (!isReadyForUser()) return false;
      window.clearTimeout(timeoutId);
      window.removeEventListener("seriestracker:my-list-controller-ready", handleReady);
      window.removeEventListener("seriestracker:my-list-ready", handleReady);
      resolve(window.SeriesTrackerMyList);
      return true;
    };
    const handleReady = () => finish();

    timeoutId = window.setTimeout(() => {
      window.removeEventListener("seriestracker:my-list-controller-ready", handleReady);
      window.removeEventListener("seriestracker:my-list-ready", handleReady);
      const error = new Error("The user's TV list did not become ready in time.");
      error.code = "watch-progress/my-list-timeout";
      reject(error);
    }, 12000);
    window.addEventListener("seriestracker:my-list-controller-ready", handleReady);
    window.addEventListener("seriestracker:my-list-ready", handleReady);
    finish();
  });
}

async function ensureSeriesInMyList(uid) {
  const controller = await waitForMyListController(uid);
  return controller.ensureInMyList(activeSeries, { silent: true, source: "watch-progress" });
}

async function loadActiveProgress(options = {}) {
  const loadId = ++activeLoad;
  watchedEpisodes.clear();
  pendingEpisodeKeys.clear();
  pendingSeasonNumbers.clear();
  progressReady = false;
  dispatchProgressEvent("seriestracker:watch-progress-loading");

  if (!authReady || !activeSeries) return;
  if (!currentUser) {
    progressReady = true;
    dispatchProgressEvent("seriestracker:watch-progress-ready");
    return;
  }

  const uid = currentUser.uid;
  try {
    const progress = await loadWatchProgress(uid, activeSeries.tvId);
    if (loadId !== activeLoad || auth.currentUser?.uid !== uid || activeSeries?.tvId !== progress.summary?.tvId && progress.summary) {
      return;
    }
    progress.episodes.forEach((episode, key) => watchedEpisodes.set(key, episode));
    progressReady = true;
    dispatchProgressEvent("seriestracker:watch-progress-ready", { storedSummary: progress.summary });
  } catch (error) {
    if (loadId !== activeLoad) return;
    watchedEpisodes.clear();
    progressReady = true;
    console.error("Could not load the user's watch progress.", error);
    if (options.showError !== false) showToast("تعذر تحميل تقدم المشاهدة حاليًا.", "error");
    dispatchProgressEvent("seriestracker:watch-progress-ready", { error });
  }
}

function configureSeries(series) {
  const normalizedSeries = normalizeSeries(series);
  if (!normalizedSeries) return false;

  activeSeries = normalizedSeries;
  seasonEpisodeTotals.clear();
  activeSeries.seasons.forEach((season) => seasonEpisodeTotals.set(season.number, season.episodeCount));
  void loadActiveProgress();
  return true;
}

function registerSeasonEpisodes(seasonNumber, episodes) {
  const normalizedSeasonNumber = normalizeInteger(seasonNumber);
  if (normalizedSeasonNumber === null || !Array.isArray(episodes)) return false;

  const uniqueEpisodes = new Set(
    episodes
      .map((episode) => normalizeInteger(episode?.episodeNumber ?? episode?.number, 1))
      .filter((episodeNumber) => episodeNumber !== null)
  );
  seasonEpisodeTotals.set(normalizedSeasonNumber, uniqueEpisodes.size);
  dispatchProgressEvent("seriestracker:watch-progress-changed", {
    source: "season-loaded",
    seasonNumber: normalizedSeasonNumber,
  });
  return true;
}

async function performEpisodeToggle(episode) {
  const normalizedEpisode = normalizeEpisode(episode);
  if (!normalizedEpisode || !activeSeries) return { status: "invalid" };
  if (!currentUser) {
    openLoginModal();
    return { status: "guest" };
  }
  if (!progressReady) return { status: "loading" };
  if (
    pendingEpisodeKeys.has(normalizedEpisode.key) ||
    pendingSeasonNumbers.has(normalizedEpisode.seasonNumber)
  ) {
    return { status: "pending" };
  }

  const uid = currentUser.uid;
  const wasWatched = watchedEpisodes.has(normalizedEpisode.key);
  const shouldWatch = !wasWatched;
  let optimisticApplied = false;
  let addedToList = false;
  pendingEpisodeKeys.add(normalizedEpisode.key);
  dispatchProgressEvent("seriestracker:watch-progress-changed", {
    source: "episode-pending",
    episodeKey: normalizedEpisode.key,
  });

  try {
    if (shouldWatch) {
      const myListResult = await ensureSeriesInMyList(uid);
      addedToList = Boolean(myListResult?.added);
    }

    if (shouldWatch) watchedEpisodes.set(normalizedEpisode.key, normalizedEpisode);
    else watchedEpisodes.delete(normalizedEpisode.key);
    optimisticApplied = true;
    const summary = calculateSummary();
    dispatchProgressEvent("seriestracker:watch-progress-changed", {
      source: "episode-optimistic",
      episodeKey: normalizedEpisode.key,
    });

    await setEpisodeWatchState(uid, activeSeries, normalizedEpisode, shouldWatch, summary);
    if (auth.currentUser?.uid !== uid) return { status: "auth-changed" };

    if (addedToList) showToast("تمت إضافة المسلسل إلى قائمتك وحفظ تقدم المشاهدة.");
    dispatchProgressEvent("seriestracker:watch-progress-saved", {
      episodeKey: normalizedEpisode.key,
      watched: shouldWatch,
      addedToList,
    });
    return { status: "saved", watched: shouldWatch, summary, addedToList };
  } catch (error) {
    if (auth.currentUser?.uid === uid) {
      if (optimisticApplied) {
        if (wasWatched) watchedEpisodes.set(normalizedEpisode.key, normalizedEpisode);
        else watchedEpisodes.delete(normalizedEpisode.key);
      }
      dispatchProgressEvent("seriestracker:watch-progress-error", {
        error,
        episodeKey: normalizedEpisode.key,
      });
      showToast("تعذر حفظ تقدم المشاهدة. حاول مرة أخرى.", "error");
    }
    console.error("Could not save the episode watch state.", error);
    return { status: "error", error };
  } finally {
    pendingEpisodeKeys.delete(normalizedEpisode.key);
    dispatchProgressEvent("seriestracker:watch-progress-changed", {
      source: "episode-settled",
      episodeKey: normalizedEpisode.key,
    });
  }
}

async function performSeasonWatchState(seasonNumber, episodes, watched) {
  const normalizedSeasonNumber = normalizeInteger(seasonNumber);
  const normalizedEpisodes = Array.isArray(episodes)
    ? episodes.map((episode) => normalizeEpisode({ ...episode, seasonNumber: normalizedSeasonNumber })).filter(Boolean)
    : [];
  if (normalizedSeasonNumber === null || !activeSeries || !normalizedEpisodes.length) return { status: "invalid" };
  if (!currentUser) {
    openLoginModal();
    return { status: "guest" };
  }
  if (!progressReady) return { status: "loading" };
  if (
    pendingSeasonNumbers.has(normalizedSeasonNumber) ||
    normalizedEpisodes.some((episode) => pendingEpisodeKeys.has(episode.key))
  ) {
    return { status: "pending" };
  }

  const changedEpisodes = normalizedEpisodes.filter((episode) => watched !== watchedEpisodes.has(episode.key));
  if (!changedEpisodes.length) return { status: "unchanged", watched: Boolean(watched) };

  const uid = currentUser.uid;
  const previousEpisodes = new Map(watchedEpisodes);
  let addedToList = false;
  pendingSeasonNumbers.add(normalizedSeasonNumber);
  changedEpisodes.forEach((episode) => pendingEpisodeKeys.add(episode.key));
  dispatchProgressEvent("seriestracker:watch-progress-changed", {
    source: "season-pending",
    seasonNumber: normalizedSeasonNumber,
  });

  try {
    if (watched) {
      const myListResult = await ensureSeriesInMyList(uid);
      addedToList = Boolean(myListResult?.added);
    }

    changedEpisodes.forEach((episode) => {
      if (watched) watchedEpisodes.set(episode.key, episode);
      else watchedEpisodes.delete(episode.key);
    });
    const summary = calculateSummary();
    dispatchProgressEvent("seriestracker:watch-progress-changed", {
      source: "season-optimistic",
      seasonNumber: normalizedSeasonNumber,
    });

    await setSeasonWatchState(uid, activeSeries, changedEpisodes, Boolean(watched), summary);
    if (auth.currentUser?.uid !== uid) return { status: "auth-changed" };

    if (addedToList) showToast("تمت إضافة المسلسل إلى قائمتك وحفظ تقدم المشاهدة.");
    dispatchProgressEvent("seriestracker:watch-progress-saved", {
      seasonNumber: normalizedSeasonNumber,
      watched: Boolean(watched),
      addedToList,
    });
    return { status: "saved", watched: Boolean(watched), summary, addedToList };
  } catch (error) {
    if (auth.currentUser?.uid === uid) {
      watchedEpisodes.clear();
      previousEpisodes.forEach((episode, key) => watchedEpisodes.set(key, episode));
      if (changedEpisodes.length > 450) await loadActiveProgress({ showError: false });
      dispatchProgressEvent("seriestracker:watch-progress-error", {
        error,
        seasonNumber: normalizedSeasonNumber,
      });
      showToast("تعذر حفظ تقدم المشاهدة. حاول مرة أخرى.", "error");
    }
    console.error("Could not save the season watch state.", error);
    return { status: "error", error };
  } finally {
    pendingSeasonNumbers.delete(normalizedSeasonNumber);
    changedEpisodes.forEach((episode) => pendingEpisodeKeys.delete(episode.key));
    dispatchProgressEvent("seriestracker:watch-progress-changed", {
      source: "season-settled",
      seasonNumber: normalizedSeasonNumber,
    });
  }
}

function toggleEpisode(episode) {
  const normalizedEpisode = normalizeEpisode(episode);
  if (!normalizedEpisode || !activeSeries) return Promise.resolve({ status: "invalid" });
  if (!currentUser) {
    openLoginModal();
    return Promise.resolve({ status: "guest" });
  }
  if (
    queuedEpisodeKeys.has(normalizedEpisode.key) ||
    queuedSeasonNumbers.has(normalizedEpisode.seasonNumber) ||
    pendingEpisodeKeys.has(normalizedEpisode.key) ||
    pendingSeasonNumbers.has(normalizedEpisode.seasonNumber)
  ) {
    return Promise.resolve({ status: "pending" });
  }

  const expectedUid = currentUser.uid;
  const expectedTvId = activeSeries.tvId;
  queuedEpisodeKeys.add(normalizedEpisode.key);
  dispatchProgressEvent("seriestracker:watch-progress-changed", {
    source: "episode-queued",
    episodeKey: normalizedEpisode.key,
  });

  return enqueueMutation(() => {
    if (currentUser?.uid !== expectedUid || activeSeries?.tvId !== expectedTvId) {
      return { status: "stale" };
    }
    return performEpisodeToggle(normalizedEpisode);
  }).finally(() => {
    queuedEpisodeKeys.delete(normalizedEpisode.key);
    dispatchProgressEvent("seriestracker:watch-progress-changed", {
      source: "episode-dequeued",
      episodeKey: normalizedEpisode.key,
    });
  });
}

function setSeasonWatched(seasonNumber, episodes, watched) {
  const normalizedSeasonNumber = normalizeInteger(seasonNumber);
  const normalizedEpisodes = Array.isArray(episodes)
    ? episodes.map((episode) => normalizeEpisode({ ...episode, seasonNumber: normalizedSeasonNumber })).filter(Boolean)
    : [];
  if (normalizedSeasonNumber === null || !activeSeries || !normalizedEpisodes.length) {
    return Promise.resolve({ status: "invalid" });
  }
  if (!currentUser) {
    openLoginModal();
    return Promise.resolve({ status: "guest" });
  }
  if (
    queuedSeasonNumbers.has(normalizedSeasonNumber) ||
    pendingSeasonNumbers.has(normalizedSeasonNumber) ||
    normalizedEpisodes.some(
      (episode) => queuedEpisodeKeys.has(episode.key) || pendingEpisodeKeys.has(episode.key)
    )
  ) {
    return Promise.resolve({ status: "pending" });
  }

  const expectedUid = currentUser.uid;
  const expectedTvId = activeSeries.tvId;
  queuedSeasonNumbers.add(normalizedSeasonNumber);
  normalizedEpisodes.forEach((episode) => queuedEpisodeKeys.add(episode.key));
  dispatchProgressEvent("seriestracker:watch-progress-changed", {
    source: "season-queued",
    seasonNumber: normalizedSeasonNumber,
  });

  return enqueueMutation(() => {
    if (currentUser?.uid !== expectedUid || activeSeries?.tvId !== expectedTvId) {
      return { status: "stale" };
    }
    return performSeasonWatchState(normalizedSeasonNumber, normalizedEpisodes, watched);
  }).finally(() => {
    queuedSeasonNumbers.delete(normalizedSeasonNumber);
    normalizedEpisodes.forEach((episode) => queuedEpisodeKeys.delete(episode.key));
    dispatchProgressEvent("seriestracker:watch-progress-changed", {
      source: "season-dequeued",
      seasonNumber: normalizedSeasonNumber,
    });
  });
}

onAuthStateChanged(auth, (firebaseUser) => {
  currentUser = getAppUser(firebaseUser);
  authReady = true;
  void loadActiveProgress();
});

window.SeriesTrackerWatchProgress = Object.freeze({
  configureSeries,
  getSeasonProgress,
  getSummary: calculateSummary,
  getUser: () => currentUser,
  getWatchedEpisodes: getWatchedEpisodeSnapshot,
  isEpisodePending: (seasonNumber, episodeNumber) =>
    pendingEpisodeKeys.has(createEpisodeKey(seasonNumber, episodeNumber)) ||
    queuedEpisodeKeys.has(createEpisodeKey(seasonNumber, episodeNumber)),
  isReady: () => progressReady,
  isSeasonPending: (seasonNumber) =>
    pendingSeasonNumbers.has(Number(seasonNumber)) || queuedSeasonNumbers.has(Number(seasonNumber)),
  isWatched: (seasonNumber, episodeNumber) => watchedEpisodes.has(createEpisodeKey(seasonNumber, episodeNumber)),
  registerSeasonEpisodes,
  setSeasonWatched,
  toggleEpisode,
});

window.dispatchEvent(new CustomEvent("seriestracker:watch-progress-controller-ready"));
