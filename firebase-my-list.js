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
const MY_LIST_COLLECTION = "myList";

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

function getMyListCollectionReference(uid) {
  return collection(db, USERS_COLLECTION, requireUid(uid), MY_LIST_COLLECTION);
}

function getMyListDocumentReference(uid, tvId) {
  const normalizedTvId = requireTvId(tvId);
  return doc(db, USERS_COLLECTION, requireUid(uid), MY_LIST_COLLECTION, String(normalizedTvId));
}

function createMyListData(series) {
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

export async function addToMyList(uid, series) {
  const data = createMyListData(series);
  await setDoc(getMyListDocumentReference(uid, data.tvId), data);
  return { ...data, addedAt: null };
}

export async function removeFromMyList(uid, tvId) {
  const normalizedTvId = requireTvId(tvId);
  await deleteDoc(getMyListDocumentReference(uid, normalizedTvId));
  return normalizedTvId;
}

export async function getMyList(uid) {
  const myListQuery = query(getMyListCollectionReference(uid), orderBy("addedAt", "desc"));
  const snapshot = await getDocs(myListQuery);
  return snapshot.docs.map((myListDocument) => {
    const data = myListDocument.data();
    return {
      tvId: Number(data.tvId) || Number(myListDocument.id),
      title: normalizeOptionalText(data.title) || "Untitled TV Show",
      posterPath: normalizeOptionalText(data.posterPath),
      backdropPath: normalizeOptionalText(data.backdropPath),
      voteAverage: normalizeVoteAverage(data.voteAverage),
      firstAirDate: normalizeOptionalText(data.firstAirDate),
      addedAt: data.addedAt || null,
    };
  });
}

export async function isInMyList(uid, tvId) {
  const snapshot = await getDoc(getMyListDocumentReference(uid, tvId));
  return snapshot.exists();
}
