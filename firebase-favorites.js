import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
} from "https://www.gstatic.com/firebasejs/12.15.0/firebase-firestore.js";
import { db } from "./firebase-config.js";

const USERS_COLLECTION = "users";
const FAVORITES_COLLECTION = "favorites";

function requireUid(uid) {
  const normalizedUid = typeof uid === "string" ? uid.trim() : "";
  if (!normalizedUid) {
    throw new TypeError("A Firebase Authentication uid is required.");
  }
  return normalizedUid;
}

function requireTvId(tvId) {
  const normalizedTvId = Number(tvId);
  if (!Number.isInteger(normalizedTvId) || normalizedTvId <= 0) {
    throw new TypeError("A valid TMDB TV id is required.");
  }
  return normalizedTvId;
}

function normalizeOptionalText(value) {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function normalizeVoteAverage(value) {
  const normalizedValue = Number(value);
  return Number.isFinite(normalizedValue) ? normalizedValue : 0;
}

function getFavoritesCollectionReference(uid) {
  return collection(db, USERS_COLLECTION, requireUid(uid), FAVORITES_COLLECTION);
}

function getFavoriteDocumentReference(uid, tvId) {
  const normalizedTvId = requireTvId(tvId);
  return doc(db, USERS_COLLECTION, requireUid(uid), FAVORITES_COLLECTION, String(normalizedTvId));
}

function createFavoriteData(series) {
  const tvId = requireTvId(series?.tvId ?? series?.id);
  const title = normalizeOptionalText(series?.title ?? series?.name);
  if (!title) {
    throw new TypeError("A TV title is required.");
  }

  return {
    tvId,
    title,
    posterPath: normalizeOptionalText(series?.posterPath),
    backdropPath: normalizeOptionalText(series?.backdropPath),
    voteAverage: normalizeVoteAverage(series?.voteAverage ?? series?.ratingValue ?? series?.rating),
    firstAirDate: normalizeOptionalText(series?.firstAirDate),
    addedAt: serverTimestamp(),
  };
}

export async function addFavorite(uid, series) {
  const data = createFavoriteData(series);
  await setDoc(getFavoriteDocumentReference(uid, data.tvId), data);
  return { ...data, addedAt: null };
}

export async function removeFavorite(uid, tvId) {
  const normalizedTvId = requireTvId(tvId);
  await deleteDoc(getFavoriteDocumentReference(uid, normalizedTvId));
  return normalizedTvId;
}

export async function getFavorites(uid) {
  const favoritesQuery = query(getFavoritesCollectionReference(uid), orderBy("addedAt", "desc"));
  const snapshot = await getDocs(favoritesQuery);
  return snapshot.docs.map((favoriteDocument) => {
    const data = favoriteDocument.data();
    return {
      tvId: Number(data.tvId) || Number(favoriteDocument.id),
      title: normalizeOptionalText(data.title) || "Untitled TV Show",
      posterPath: normalizeOptionalText(data.posterPath),
      backdropPath: normalizeOptionalText(data.backdropPath),
      voteAverage: normalizeVoteAverage(data.voteAverage),
      firstAirDate: normalizeOptionalText(data.firstAirDate),
      addedAt: data.addedAt || null,
    };
  });
}

export async function isFavorite(uid, tvId) {
  const snapshot = await getDoc(getFavoriteDocumentReference(uid, tvId));
  return snapshot.exists();
}
