import {
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from "https://www.gstatic.com/firebasejs/12.15.0/firebase-firestore.js";
import { db } from "./firebase-config.js";

const USERS_COLLECTION = "users";
const USERNAME_CHANGE_COOLDOWN_MS = 30 * 24 * 60 * 60 * 1000;
const pendingUserDocuments = new Map();

function requireUid(uid) {
  const normalizedUid = typeof uid === "string" ? uid.trim() : "";
  if (!normalizedUid) {
    throw new TypeError("A Firebase Authentication uid is required.");
  }
  return normalizedUid;
}

function getUserDocumentReference(uid) {
  return doc(db, USERS_COLLECTION, requireUid(uid));
}

function normalizeOptionalText(value) {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function getTimestampDate(value) {
  if (value?.toDate instanceof Function) {
    return value.toDate();
  }

  const date = value instanceof Date ? value : null;
  return date && Number.isFinite(date.getTime()) ? date : null;
}

function getUsername(user, profile) {
  const requestedUsername = normalizeOptionalText(profile.username);
  const authenticationName = normalizeOptionalText(user.displayName);
  const emailUsername = normalizeOptionalText(user.email?.split("@")[0]);
  return requestedUsername || authenticationName || emailUsername || "User";
}

function createUserDocumentData(user, profile = {}) {
  return {
    uid: user.uid,
    username: getUsername(user, profile),
    email: normalizeOptionalText(user.email),
    birthDate: normalizeOptionalText(profile.birthDate ?? profile.birthdate),
    createdAt: serverTimestamp(),
  };
}

async function readUserDocument(uid) {
  const reference = getUserDocumentReference(uid);
  const snapshot = await getDoc(reference);
  return { reference, snapshot };
}

export async function getUserDocument(uid) {
  const { snapshot } = await readUserDocument(uid);
  return snapshot.exists() ? snapshot.data() : null;
}

export async function createUserDocumentForNewAccount(user, profile = {}) {
  if (!user?.uid) {
    throw new TypeError("A newly created Firebase user is required.");
  }

  await setDoc(getUserDocumentReference(user.uid), createUserDocumentData(user, profile));
  return { created: true, data: null };
}

export async function ensureUserDocument(user, profile = {}) {
  if (!user?.uid) {
    throw new TypeError("A signed-in Firebase user is required.");
  }

  const activeRequest = pendingUserDocuments.get(user.uid);
  if (activeRequest) {
    return activeRequest;
  }

  const request = (async () => {
    const { reference, snapshot } = await readUserDocument(user.uid);
    if (snapshot.exists()) {
      return { created: false, data: snapshot.data() };
    }

    await setDoc(reference, createUserDocumentData(user, profile));
    return { created: true, data: null };
  })();

  pendingUserDocuments.set(user.uid, request);

  try {
    return await request;
  } finally {
    if (pendingUserDocuments.get(user.uid) === request) {
      pendingUserDocuments.delete(user.uid);
    }
  }
}

export async function updateUserProfileData(uid, { username } = {}) {
  const normalizedUsername = normalizeOptionalText(username);
  if (!normalizedUsername) {
    throw new TypeError("A username is required to update the Firestore user profile.");
  }

  await updateDoc(getUserDocumentReference(uid), {
    username: normalizedUsername,
    usernameChangedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  return { username: normalizedUsername };
}

export async function getUsernameChangeStatus(uid) {
  const userData = await getUserDocument(uid);
  const changedAt = getTimestampDate(userData?.usernameChangedAt);
  if (!changedAt) {
    return {
      canChange: true,
      changedAt: null,
      nextAllowedAt: null,
      remainingMs: 0,
    };
  }

  const nextAllowedAt = new Date(changedAt.getTime() + USERNAME_CHANGE_COOLDOWN_MS);
  const remainingMs = Math.max(0, nextAllowedAt.getTime() - Date.now());
  return {
    canChange: remainingMs === 0,
    changedAt,
    nextAllowedAt,
    remainingMs,
  };
}
