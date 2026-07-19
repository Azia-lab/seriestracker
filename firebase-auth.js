import {
  browserLocalPersistence,
  browserSessionPersistence,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
} from "https://www.gstatic.com/firebasejs/12.15.0/firebase-auth.js";
import { createAccountManager } from "./account-management.js";
import { createDisabledAccountManager } from "./disabled-account.js";
import { isDisposableEmailDomain } from "./disposable-email-check.js";
import { getAppUser, requiresEmailVerification } from "./auth-user-state.js";
import { createEmailVerificationManager } from "./email-verification.js";
import { auth, googleProvider } from "./firebase-config.js";
import {
  createUserDocumentForNewAccount,
  ensureUserDocument,
  getUsernameChangeStatus,
  updateUserProfileData,
} from "./firebase-firestore.js";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const AUTH_UI_HINT_KEY = "seriesTrackerAuthUiHint";
const authUI = window.SeriesTrackerAuthUI;
let currentUser = null;
let toastTimer = 0;
let authModalCloseTimer = 0;
let pendingSignupProfile = null;

function syncAuthUiHint(user) {
  try {
    if (!user) {
      localStorage.removeItem(AUTH_UI_HINT_KEY);
    } else {
      const source = user.displayName?.trim() || user.email?.split("@")[0]?.trim() || "User";
      const firstCharacter = source.charAt(0);
      const initial = /^[A-Za-z]$/.test(firstCharacter) ? firstCharacter.toUpperCase() : "U";
      localStorage.setItem(AUTH_UI_HINT_KEY, JSON.stringify({ initial }));
    }
  } catch {
    // The authenticated state still works when local storage is unavailable.
  }

  document.documentElement.classList.remove("auth-state-hinted");
  document.documentElement.style.removeProperty("--auth-initial");
}

async function syncUserDocument(user, profile = {}) {
  try {
    return await ensureUserDocument(user, profile);
  } catch (error) {
    console.error("Could not ensure the Firestore user document.", error);
    return null;
  }
}

function ensureAuthToast() {
  let toast = document.querySelector("[data-auth-toast]");
  if (toast) {
    return toast;
  }

  toast = document.createElement("div");
  toast.className = "auth-toast";
  toast.dataset.authToast = "";
  toast.setAttribute("role", "status");
  toast.setAttribute("aria-live", "polite");
  toast.setAttribute("aria-atomic", "true");
  toast.innerHTML = '<span class="auth-toast-mark" aria-hidden="true"></span><span data-auth-toast-message></span>';
  document.body.appendChild(toast);
  return toast;
}

function showToast(message, type = "success") {
  const toast = ensureAuthToast();
  const messageElement = toast.querySelector("[data-auth-toast-message]");
  window.clearTimeout(toastTimer);

  if (messageElement) {
    messageElement.textContent = message;
  }

  toast.classList.toggle("is-error", type === "error");
  toast.classList.remove("is-visible");
  window.requestAnimationFrame(() => toast.classList.add("is-visible"));
  toastTimer = window.setTimeout(() => toast.classList.remove("is-visible"), 3600);
}

function setFormMessage(form, message, type = "error") {
  authUI?.setFormStatus(form, message, type);
}

function clearFormMessage(form) {
  authUI?.clearFormStatus(form);
}

function dispatchAppAuthState(user, detail = {}) {
  window.dispatchEvent(
    new CustomEvent("seriestracker:auth-state-changed", {
      detail: { user, ...detail },
    })
  );
}

function setButtonBusy(button, isBusy, busyLabel) {
  if (!button) {
    return;
  }

  const label = button.querySelector("span") || button;
  if (isBusy) {
    button.dataset.authOriginalLabel = label.textContent.trim();
    label.textContent = busyLabel;
    button.disabled = true;
    button.setAttribute("aria-busy", "true");
    button.classList.add("is-auth-loading");
    return;
  }

  if (button.dataset.authOriginalLabel) {
    label.textContent = button.dataset.authOriginalLabel;
  }
  delete button.dataset.authOriginalLabel;
  button.disabled = false;
  button.removeAttribute("aria-busy");
  button.classList.remove("is-auth-loading");
}

function resetAuthenticationForm(form, resetAll = false) {
  if (!form) {
    return;
  }

  if (resetAll) {
    form.reset();
  } else {
    form.querySelectorAll('input[type="email"], input[type="password"], input[type="text"][data-password-input]').forEach((input) => {
      input.value = "";
    });
  }

  form.querySelectorAll(".has-error").forEach((field) => field.classList.remove("has-error"));
  form.querySelectorAll("[data-signup-error]").forEach((error) => {
    error.textContent = "";
  });
  form.querySelectorAll('[aria-invalid="true"]').forEach((input) => input.removeAttribute("aria-invalid"));
  form.querySelectorAll("[data-password-input]").forEach((input) => {
    input.type = "password";
  });
  form.querySelectorAll("[data-toggle-password]").forEach((toggle) => {
    toggle.setAttribute("aria-pressed", "false");
    toggle.setAttribute("aria-label", "إظهار كلمة المرور");
    const icon = toggle.querySelector("[data-password-icon]");
    if (icon) {
      icon.src = "logo/view.png";
    }
  });
  clearFormMessage(form);
}

function closeAuthenticationModalSoon(delay = 180) {
  window.clearTimeout(authModalCloseTimer);
  authModalCloseTimer = window.setTimeout(() => {
    document.querySelectorAll("[data-login-modal].open").forEach((modal) => {
      modal.classList.remove("open");
      modal.setAttribute("aria-hidden", "true");
    });
    if (!document.querySelector(".modal-backdrop.open")) {
      document.body.classList.remove("modal-open");
    }
  }, delay);
}

function getFirebaseErrorMessage(error) {
  const messages = {
    "auth/email-already-in-use": "البريد الإلكتروني مستخدم بالفعل.",
    "auth/invalid-email": "أدخل بريدًا إلكترونيًا بصيغة صحيحة.",
    "auth/weak-password": "يجب ألا تقل كلمة المرور عن 8 أحرف.",
    "auth/user-not-found": "الحساب غير موجود.",
    "auth/wrong-password": "كلمة المرور غير صحيحة.",
    "auth/invalid-credential": "البريد الإلكتروني أو كلمة المرور غير صحيحة.",
    "auth/account-exists-with-different-credential": "يوجد حساب بهذا البريد باستخدام طريقة تسجيل دخول مختلفة.",
    "auth/popup-closed-by-user": "تم إغلاق نافذة Google قبل إكمال تسجيل الدخول.",
    "auth/popup-blocked": "تعذر فتح نافذة Google. اسمح بالنوافذ المنبثقة ثم حاول مرة أخرى.",
    "auth/cancelled-popup-request": "تم إلغاء محاولة تسجيل الدخول السابقة.",
    "auth/too-many-requests": "تم إيقاف المحاولات مؤقتًا. حاول مرة أخرى لاحقًا.",
    "auth/network-request-failed": "تعذر الاتصال بالخدمة. تحقق من اتصال الإنترنت وحاول مرة أخرى.",
    "auth/operation-not-allowed": "طريقة تسجيل الدخول هذه غير مفعلة في Firebase بعد.",
    "auth/unauthorized-domain": "هذا النطاق غير مضاف إلى النطاقات المصرح بها في Firebase.",
    "auth/requires-recent-login": "لأمان حسابك، يلزم تأكيد هويتك مرة أخرى قبل تنفيذ هذا الإجراء.",
    "auth/user-mismatch": "الحساب المستخدم لتأكيد الهوية لا يطابق الحساب الحالي.",
    "auth/user-disabled": "تم تعطيل هذا الحساب.",
    "auth/user-token-expired": "انتهت جلسة تسجيل الدخول. سجّل الدخول مرة أخرى ثم أعد المحاولة.",
    "auth/credential-already-in-use": "بيانات الدخول هذه مرتبطة بحساب آخر.",
    "auth/provider-already-linked": "طريقة تسجيل الدخول هذه مرتبطة بالحساب بالفعل.",
    "auth/operation-not-supported-in-this-environment": "لا يدعم المتصفح الحالي هذه العملية.",
    "auth/internal-error": "تعذر إكمال العملية حاليًا. حاول مرة أخرى.",
  };

  return messages[error?.code] || "حدث خطأ غير متوقع. حاول مرة أخرى.";
}

function clearLoginInvalidState(form) {
  form.querySelectorAll("[data-login-email], [data-login-password]").forEach((input) => {
    input.removeAttribute("aria-invalid");
  });
}

function validateLoginForm(form) {
  const emailInput = form.querySelector("[data-login-email]");
  const passwordInput = form.querySelector("[data-login-password]");
  const email = emailInput?.value.trim() || "";
  const password = passwordInput?.value || "";

  clearLoginInvalidState(form);

  if (!email) {
    emailInput?.setAttribute("aria-invalid", "true");
    emailInput?.focus();
    return { valid: false, message: "البريد الإلكتروني مطلوب." };
  }

  if (!EMAIL_PATTERN.test(email)) {
    emailInput?.setAttribute("aria-invalid", "true");
    emailInput?.focus();
    return { valid: false, message: "أدخل بريدًا إلكترونيًا بصيغة صحيحة." };
  }

  if (!password) {
    passwordInput?.setAttribute("aria-invalid", "true");
    passwordInput?.focus();
    return { valid: false, message: "كلمة المرور مطلوبة." };
  }

  if (password.length < 8) {
    passwordInput?.setAttribute("aria-invalid", "true");
    passwordInput?.focus();
    return { valid: false, message: "يجب ألا تقل كلمة المرور عن 8 أحرف." };
  }

  return { valid: true, email, password };
}

async function handleLogin(form) {
  if (form.dataset.authBusy === "true") {
    return;
  }

  clearFormMessage(form);
  const validation = validateLoginForm(form);
  if (!validation.valid) {
    setFormMessage(form, validation.message);
    return;
  }

  const submitButton = form.querySelector("[data-login-submit]");
  const rememberUser = Boolean(form.querySelector("[data-login-remember]")?.checked);
  form.dataset.authBusy = "true";
  setButtonBusy(submitButton, true, "جاري تسجيل الدخول...");

  try {
    await setPersistence(auth, rememberUser ? browserLocalPersistence : browserSessionPersistence);
    const credential = await signInWithEmailAndPassword(auth, validation.email, validation.password);

    if (requiresEmailVerification(credential.user)) {
      currentUser = null;
      accountManager.setUser(null);
      resetAuthenticationForm(form);
      closeAuthenticationModalSoon(0);
      emailVerificationManager.show(credential.user, {
        message: "يجب تأكيد بريدك الإلكتروني قبل الدخول إلى الموقع.",
        type: "error",
      });
      showToast("يجب تأكيد البريد الإلكتروني أولًا.", "error");
      return;
    }

    await syncUserDocument(credential.user);
    resetAuthenticationForm(form);
    showToast("تم تسجيل الدخول بنجاح.");
    closeAuthenticationModalSoon();
  } catch (error) {
    setFormMessage(form, getFirebaseErrorMessage(error));
  } finally {
    delete form.dataset.authBusy;
    setButtonBusy(submitButton, false);
  }
}

async function handleSignup(form) {
  if (form.dataset.authBusy === "true") {
    return;
  }

  clearFormMessage(form);
  const validation = authUI?.validateSignup(form);
  if (!validation?.valid) {
    return;
  }

  const { birthdate, email, password, username } = validation.values;
  form.dataset.authBusy = "true";
  const usesDisposableEmail = await isDisposableEmailDomain(email);
  delete form.dataset.authBusy;
  if (usesDisposableEmail) {
    const emailField = form.querySelector('[data-signup-field="email"]');
    const emailError = emailField?.querySelector('[data-signup-error="email"]');
    emailField?.classList.add("has-error");
    emailField?.querySelector("input")?.setAttribute("aria-invalid", "true");
    if (emailError) {
      emailError.textContent = "هذا النطاق غير مدعوم.";
    }
    return;
  }

  const signupProfile = { username, birthDate: birthdate };
  const submitButton = form.querySelector(".signup-submit");
  form.dataset.authBusy = "true";
  pendingSignupProfile = signupProfile;
  setButtonBusy(submitButton, true, "جاري إنشاء الحساب...");

  try {
    await setPersistence(auth, browserLocalPersistence);
    const credential = await createUserWithEmailAndPassword(auth, email, password);

    try {
      await updateProfile(credential.user, { displayName: username });
    } catch (profileError) {
      console.warn("Account created, but the display name could not be updated.", profileError);
    }

    try {
      await createUserDocumentForNewAccount(credential.user, signupProfile);
    } catch (documentError) {
      console.error("Could not create the Firestore document for the new account.", documentError);
    }
    currentUser = null;
    accountManager.setUser(null);

    resetAuthenticationForm(form, true);
    submitButton.disabled = true;
    submitButton.setAttribute("aria-disabled", "true");
    closeAuthenticationModalSoon(0);
    await emailVerificationManager.sendInitial(credential.user);
  } catch (error) {
    setFormMessage(form, getFirebaseErrorMessage(error));
  } finally {
    pendingSignupProfile = null;
    delete form.dataset.authBusy;
    setButtonBusy(submitButton, false);
    if (!form.querySelector('[data-signup-input="terms"]')?.checked) {
      submitButton.disabled = true;
      submitButton.setAttribute("aria-disabled", "true");
    }
  }
}

async function handleGoogleLogin(button) {
  if (button.dataset.authBusy === "true") {
    return;
  }

  const loginForm = button.closest('[data-auth-view="login"]')?.querySelector("[data-login-form]");
  const rememberUser = Boolean(loginForm?.querySelector("[data-login-remember]")?.checked);
  clearFormMessage(loginForm);
  button.dataset.authBusy = "true";
  setButtonBusy(button, true, "جاري فتح Google...");

  try {
    const credential = await signInWithPopup(auth, googleProvider);
    await syncUserDocument(credential.user);

    try {
      await setPersistence(auth, rememberUser ? browserLocalPersistence : browserSessionPersistence);
    } catch (persistenceError) {
      console.warn("Google sign-in succeeded, but the selected persistence could not be applied.", persistenceError);
    }

    resetAuthenticationForm(loginForm);
    showToast("تم تسجيل الدخول بواسطة Google بنجاح.");
    closeAuthenticationModalSoon();
  } catch (error) {
    const message = getFirebaseErrorMessage(error);
    setFormMessage(loginForm, message);
    if (error?.code !== "auth/popup-closed-by-user") {
      showToast(message, "error");
    }
  } finally {
    delete button.dataset.authBusy;
    setButtonBusy(button, false);
  }
}

async function handlePasswordReset(link) {
  const form = link.closest("[data-login-form]");
  const emailInput = form?.querySelector("[data-login-email]");
  const email = emailInput?.value.trim() || "";
  clearFormMessage(form);

  if (!email || !EMAIL_PATTERN.test(email)) {
    emailInput?.setAttribute("aria-invalid", "true");
    emailInput?.focus();
    setFormMessage(form, email ? "أدخل بريدًا إلكترونيًا بصيغة صحيحة." : "أدخل بريدك الإلكتروني أولًا لإرسال رابط الاستعادة.");
    return;
  }

  emailInput.removeAttribute("aria-invalid");

  if (link.dataset.authBusy === "true") {
    return;
  }

  link.dataset.authBusy = "true";
  link.setAttribute("aria-busy", "true");
  link.setAttribute("aria-disabled", "true");

  try {
    await sendPasswordResetEmail(auth, email);
    setFormMessage(form, "تم إرسال رابط إعادة تعيين كلمة المرور.", "success");
    showToast("تم إرسال رابط إعادة تعيين كلمة المرور إلى بريدك.");
  } catch (error) {
    setFormMessage(form, getFirebaseErrorMessage(error));
  } finally {
    delete link.dataset.authBusy;
    link.removeAttribute("aria-busy");
    link.removeAttribute("aria-disabled");
  }
}

async function logout() {
  await signOut(auth);
  showToast("تم تسجيل الخروج بنجاح.");
}

const accountManager = createAccountManager({
  auth,
  googleProvider,
  showToast,
  translateError: getFirebaseErrorMessage,
  setButtonBusy,
  onLogout: logout,
  onUpdateUsername: (user, username) => updateUserProfileData(user.uid, { username }),
  onGetUsernameChangeStatus: (user) => getUsernameChangeStatus(user.uid),
});

const disabledAccountManager = createDisabledAccountManager({
  auth,
  onLogout: logout,
  setButtonBusy,
  translateError: getFirebaseErrorMessage,
});

async function activateVerifiedUser(user) {
  const appUser = getAppUser(user);
  if (!appUser) {
    throw new Error("The Firebase user is still awaiting email verification.");
  }

  currentUser = appUser;
  await syncUserDocument(appUser);
  accountManager.setUser(appUser);
  dispatchAppAuthState(appUser, { verificationRequired: false });
  showToast("تم تأكيد بريدك الإلكتروني وتفعيل حسابك بنجاح.");

  window.setTimeout(() => {
    window.location.assign(new URL("index.html", window.location.href).href);
  }, 320);
}

const emailVerificationManager = createEmailVerificationManager({
  auth,
  setButtonBusy,
  showToast,
  translateError: getFirebaseErrorMessage,
  onVerified: activateVerifiedUser,
  onCancel: logout,
});

document.querySelectorAll("[data-login-form]").forEach((form) => {
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    void handleLogin(form);
  });
});

document.querySelectorAll("[data-signup-form]").forEach((form) => {
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    void handleSignup(form);
  });
});

document.querySelectorAll("[data-google-login]").forEach((button) => {
  button.addEventListener("click", () => void handleGoogleLogin(button));
});

document.querySelectorAll("[data-reset-password]").forEach((link) => {
  link.addEventListener("click", (event) => {
    event.preventDefault();
    void handlePasswordReset(link);
  });
});

onAuthStateChanged(auth, (firebaseUser) => {
  const appUser = getAppUser(firebaseUser);
  const verificationRequired = Boolean(firebaseUser && !appUser);
  currentUser = appUser;
  accountManager.setUser(appUser);
  disabledAccountManager.setUser(appUser);
  syncAuthUiHint(appUser);
  document.documentElement.classList.add("auth-state-ready");

  if (verificationRequired) {
    emailVerificationManager.show(firebaseUser);
  } else {
    emailVerificationManager.hide();
  }

  if (appUser) {
    void syncUserDocument(appUser, pendingSignupProfile || {});
  }
  dispatchAppAuthState(appUser, { verificationRequired });
});

window.SeriesTrackerAuth = Object.freeze({
  getCurrentUser: () => currentUser,
  isEmailVerificationRequired: () => requiresEmailVerification(auth.currentUser),
  openAccountSettings: () => accountManager.openSettings(),
  signOut: () => (currentUser ? logout() : Promise.resolve()),
});

export { logout };
