import {
  collection,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  writeBatch,
} from "https://www.gstatic.com/firebasejs/12.15.0/firebase-firestore.js";
import { db } from "./firebase-config.js";

const USERS_COLLECTION = "users";
const WATCH_PROGRESS_COLLECTION = "watchProgress";
const EPISODES_COLLECTION = "episodes";
const MAX_EPISODE_WRITES_PER_BATCH = 450;

function requireUid(uid) {
  const normalizedUid = typeof uid === "string" ? uid.trim() : "";
  if (!normalizedUid) throw new TypeError("A Firebase Authentication uid is required.");
  return normalizedUid;
}

function requireInteger(value, label, minimum = 0) {
  const normalizedValue = Number(value);
  if (!Number.isInteger(normalizedValue) || normalizedValue < minimum) {
    throw new TypeError(`${label} must be an integer greater than or equal to ${minimum}.`);
  }
  return normalizedValue;
}

function requireTvId(tvId) {
  return requireInteger(tvId, "TMDB TV id", 1);
}

function normalizeOptionalText(value) {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function normalizeNullableInteger(value, minimum = 0) {
  if (value === null || value === undefined || value === "") return null;
  const normalizedValue = Number(value);
  return Number.isInteger(normalizedValue) && normalizedValue >= minimum ? normalizedValue : null;
}

function normalizeEpisode(episode) {
  return {
    seasonNumber: requireInteger(episode?.seasonNumber, "Season number"),
    episodeNumber: requireInteger(episode?.episodeNumber, "Episode number", 1),
  };
}

export function createEpisodeKey(seasonNumber, episodeNumber) {
  return `s${requireInteger(seasonNumber, "Season number")}e${requireInteger(episodeNumber, "Episode number", 1)}`;
}

function getProgressReference(uid, tvId) {
  return doc(
    db,
    USERS_COLLECTION,
    requireUid(uid),
    WATCH_PROGRESS_COLLECTION,
    String(requireTvId(tvId))
  );
}

function getEpisodesCollectionReference(uid, tvId) {
  return collection(getProgressReference(uid, tvId), EPISODES_COLLECTION);
}

function getEpisodeReference(uid, tvId, episode) {
  const normalizedEpisode = normalizeEpisode(episode);
  return doc(
    getEpisodesCollectionReference(uid, tvId),
    createEpisodeKey(normalizedEpisode.seasonNumber, normalizedEpisode.episodeNumber)
  );
}

function createSummaryData(series, summary) {
  const tvId = requireTvId(series?.tvId ?? series?.id ?? summary?.tvId);
  const title = normalizeOptionalText(series?.title ?? series?.name ?? summary?.title);
  if (!title) throw new TypeError("A TV title is required.");

  const totalEpisodes = requireInteger(summary?.totalEpisodes ?? 0, "Total episodes");
  const totalWatchedEpisodes = Math.min(
    requireInteger(summary?.totalWatchedEpisodes ?? 0, "Total watched episodes"),
    totalEpisodes
  );
  const rawPercent = Number(summary?.progressPercent);
  const progressPercent = Number.isFinite(rawPercent)
    ? Math.min(100, Math.max(0, Math.round(rawPercent * 10) / 10))
    : 0;

  return {
    tvId,
    title,
    posterPath: normalizeOptionalText(series?.posterPath ?? summary?.posterPath),
    backdropPath: normalizeOptionalText(series?.backdropPath ?? summary?.backdropPath),
    currentSeason: normalizeNullableInteger(summary?.currentSeason),
    currentEpisode: normalizeNullableInteger(summary?.currentEpisode, 1),
    totalWatchedEpisodes,
    totalEpisodes,
    progressPercent,
    isCompleted: Boolean(summary?.isCompleted) && totalEpisodes > 0,
    updatedAt: serverTimestamp(),
  };
}

function normalizeStoredSummary(snapshot, tvId) {
  if (!snapshot.exists()) return null;
  const data = snapshot.data();
  return {
    tvId: Number(data.tvId) || requireTvId(tvId),
    title: normalizeOptionalText(data.title) || "Untitled TV Show",
    posterPath: normalizeOptionalText(data.posterPath),
    backdropPath: normalizeOptionalText(data.backdropPath),
    currentSeason: normalizeNullableInteger(data.currentSeason),
    currentEpisode: normalizeNullableInteger(data.currentEpisode, 1),
    totalWatchedEpisodes: requireInteger(data.totalWatchedEpisodes ?? 0, "Total watched episodes"),
    totalEpisodes: requireInteger(data.totalEpisodes ?? 0, "Total episodes"),
    progressPercent: Number(data.progressPercent) || 0,
    isCompleted: Boolean(data.isCompleted),
    updatedAt: data.updatedAt || null,
  };
}

export async function getWatchProgressSummary(uid, tvId) {
  const snapshot = await getDoc(getProgressReference(uid, tvId));
  return normalizeStoredSummary(snapshot, tvId);
}

export async function getWatchProgressSummaries(uid) {
  const progressCollection = collection(
    db,
    USERS_COLLECTION,
    requireUid(uid),
    WATCH_PROGRESS_COLLECTION
  );
  const snapshot = await getDocs(query(progressCollection, orderBy("updatedAt", "desc")));
  return snapshot.docs.map((progressDocument) =>
    normalizeStoredSummary(progressDocument, progressDocument.id)
  );
}

export async function getWatchedEpisodes(uid, tvId) {
  const snapshot = await getDocs(getEpisodesCollectionReference(uid, tvId));
  return snapshot.docs.reduce((episodes, episodeDocument) => {
    const data = episodeDocument.data();
    const seasonNumber = normalizeNullableInteger(data.seasonNumber);
    const episodeNumber = normalizeNullableInteger(data.episodeNumber, 1);
    if (data.watched !== false && seasonNumber !== null && episodeNumber !== null) {
      const key = createEpisodeKey(seasonNumber, episodeNumber);
      episodes.set(key, {
        key,
        seasonNumber,
        episodeNumber,
        watchedAt: data.watchedAt || null,
      });
    }
    return episodes;
  }, new Map());
}

export async function loadWatchProgress(uid, tvId) {
  const [summary, episodes] = await Promise.all([
    getWatchProgressSummary(uid, tvId),
    getWatchedEpisodes(uid, tvId),
  ]);
  return { summary, episodes };
}

export async function saveWatchProgressSummary(uid, series, summary) {
  const data = createSummaryData(series, summary);
  await setDoc(getProgressReference(uid, data.tvId), data, { merge: true });
  return { ...data, updatedAt: null };
}

export async function setEpisodeWatchState(uid, series, episode, watched, summary) {
  const normalizedEpisode = normalizeEpisode(episode);
  const summaryData = createSummaryData(series, summary);
  const batch = writeBatch(db);
  const episodeReference = getEpisodeReference(uid, summaryData.tvId, normalizedEpisode);

  if (watched) {
    batch.set(episodeReference, {
      seasonNumber: normalizedEpisode.seasonNumber,
      episodeNumber: normalizedEpisode.episodeNumber,
      watched: true,
      watchedAt: serverTimestamp(),
    });
  } else {
    batch.delete(episodeReference);
  }

  batch.set(getProgressReference(uid, summaryData.tvId), summaryData, { merge: true });
  await batch.commit();
  return { ...summaryData, updatedAt: null };
}

export async function setSeasonWatchState(uid, series, episodes, watched, summary) {
  const normalizedEpisodes = [...new Map(
    (episodes || []).map((episode) => {
      const normalizedEpisode = normalizeEpisode(episode);
      return [createEpisodeKey(normalizedEpisode.seasonNumber, normalizedEpisode.episodeNumber), normalizedEpisode];
    })
  ).values()];
  const summaryData = createSummaryData(series, summary);
  const chunks = [];

  for (let index = 0; index < normalizedEpisodes.length; index += MAX_EPISODE_WRITES_PER_BATCH) {
    chunks.push(normalizedEpisodes.slice(index, index + MAX_EPISODE_WRITES_PER_BATCH));
  }
  if (!chunks.length) chunks.push([]);

  for (let index = 0; index < chunks.length; index += 1) {
    const batch = writeBatch(db);
    chunks[index].forEach((episode) => {
      const episodeReference = getEpisodeReference(uid, summaryData.tvId, episode);
      if (watched) {
        batch.set(episodeReference, {
          seasonNumber: episode.seasonNumber,
          episodeNumber: episode.episodeNumber,
          watched: true,
          watchedAt: serverTimestamp(),
        });
      } else {
        batch.delete(episodeReference);
      }
    });

    if (index === chunks.length - 1) {
      batch.set(getProgressReference(uid, summaryData.tvId), summaryData, { merge: true });
    }
    await batch.commit();
  }

  return { ...summaryData, updatedAt: null };
}
