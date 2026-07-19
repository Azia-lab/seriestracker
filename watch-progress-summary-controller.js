import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/12.15.0/firebase-auth.js";
import { getAppUser } from "./auth-user-state.js";
import { auth } from "./firebase-config.js";
import { getWatchProgressSummaries } from "./firebase-watch-progress.js";

const progressCache = new Map();
let currentUser = null;
let progressReady = false;
let activeLoad = 0;

function getTimestampValue(timestamp) {
  if (typeof timestamp?.toMillis === "function") return timestamp.toMillis();
  if (timestamp instanceof Date) return timestamp.getTime();
  return 0;
}

function getProgressSnapshot() {
  return [...progressCache.values()].sort(
    (first, second) => getTimestampValue(second.updatedAt) - getTimestampValue(first.updatedAt)
  );
}

function dispatchProgressSummaryEvent(name, detail = {}) {
  window.dispatchEvent(
    new CustomEvent(name, {
      detail: {
        items: getProgressSnapshot(),
        user: currentUser,
        ...detail,
      },
    })
  );
}

onAuthStateChanged(auth, async (firebaseUser) => {
  const user = getAppUser(firebaseUser);
  const loadId = ++activeLoad;
  currentUser = user;
  progressReady = false;
  progressCache.clear();
  dispatchProgressSummaryEvent("seriestracker:watch-progress-summaries-loading");

  if (!user) {
    progressReady = true;
    dispatchProgressSummaryEvent("seriestracker:watch-progress-summaries-ready");
    return;
  }

  try {
    const summaries = await getWatchProgressSummaries(user.uid);
    if (loadId !== activeLoad || auth.currentUser?.uid !== user.uid) return;
    summaries.forEach((summary) => progressCache.set(summary.tvId, summary));
    progressReady = true;
    dispatchProgressSummaryEvent("seriestracker:watch-progress-summaries-ready");
  } catch (error) {
    if (loadId !== activeLoad) return;
    progressReady = true;
    console.error("Could not load watch progress summaries.", error);
    dispatchProgressSummaryEvent("seriestracker:watch-progress-summaries-ready", { error });
  }
});

window.SeriesTrackerWatchProgressSummaries = Object.freeze({
  get: (tvId) => progressCache.get(Number(tvId)) || null,
  getAll: getProgressSnapshot,
  getUser: () => currentUser,
  isReady: () => progressReady,
});

window.dispatchEvent(new CustomEvent("seriestracker:watch-progress-summaries-controller-ready"));
