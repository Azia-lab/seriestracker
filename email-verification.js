import {
  reload,
  sendEmailVerification,
} from "https://www.gstatic.com/firebasejs/12.15.0/firebase-auth.js";
import { requiresEmailVerification } from "./auth-user-state.js";

const RESEND_COOLDOWN_MS = 60 * 1000;
const COOLDOWN_STORAGE_KEY = "seriesTrackerEmailVerificationCooldown";
const FOCUSABLE_SELECTOR = [
  "button:not([disabled])",
  "input:not([disabled])",
  "a[href]",
  '[tabindex]:not([tabindex="-1"])',
].join(",");

function createVerificationModal() {
  const template = document.createElement("template");
  template.innerHTML = `
    <div class="modal-backdrop email-verification-backdrop" data-email-verification-modal aria-hidden="true">
      <section class="login-modal email-verification-modal" role="dialog" aria-modal="true" aria-labelledby="email-verification-title" aria-describedby="email-verification-description">
        <button class="close-modal" type="button" aria-label="إغلاق نافذة التحقق وتسجيل الخروج" data-close-verification>×</button>
        <img class="modal-logo" src="logo/weblogo.png" alt="" />
        <span class="email-verification-icon" aria-hidden="true">
          <img src="logo/email.png" alt="" />
        </span>
        <h2 id="email-verification-title">تأكيد البريد الإلكتروني</h2>
        <p class="login-intro" id="email-verification-description">أرسلنا رابط تحقق إلى بريدك الإلكتروني. افتح الرسالة واضغط على الرابط لإكمال تفعيل حسابك.</p>
        <strong class="email-verification-address" dir="ltr" data-verification-email></strong>
        <p class="auth-form-status is-info" data-verification-status role="status" aria-live="polite"></p>
        <div class="email-verification-actions">
          <button class="primary-btn full-width" type="button" data-check-verification>
            <span>اكمال التحقق</span>
            <span class="email-verification-spinner" aria-hidden="true"></span>
          </button>
          <button class="ghost-btn full-width" type="button" data-resend-verification>
            <span>إعادة إرسال رابط التحقق</span>
            <span class="email-verification-spinner" aria-hidden="true"></span>
          </button>
        </div>
        <p class="email-verification-countdown" data-verification-countdown aria-live="polite"></p>
      </section>
    </div>
  `;
  return template.content.firstElementChild;
}

function readCooldownRecord() {
  try {
    return JSON.parse(window.localStorage.getItem(COOLDOWN_STORAGE_KEY) || "null");
  } catch {
    return null;
  }
}

function writeCooldownRecord(user) {
  try {
    window.localStorage.setItem(
      COOLDOWN_STORAGE_KEY,
      JSON.stringify({ uid: user.uid, sentAt: Date.now() })
    );
  } catch {
    // The in-memory cooldown still prevents repeated clicks in this page.
  }
}

export function createEmailVerificationManager({
  auth,
  setButtonBusy,
  showToast,
  translateError,
  onVerified,
  onCancel,
}) {
  const modal = createVerificationModal();
  const dialog = modal.querySelector(".email-verification-modal");
  const emailElement = modal.querySelector("[data-verification-email]");
  const statusElement = modal.querySelector("[data-verification-status]");
  const countdownElement = modal.querySelector("[data-verification-countdown]");
  const resendButton = modal.querySelector("[data-resend-verification]");
  const checkButton = modal.querySelector("[data-check-verification]");
  const closeButton = modal.querySelector("[data-close-verification]");
  let pendingUser = null;
  let lastSentAt = 0;
  let countdownTimer = 0;
  let isSending = false;
  let isChecking = false;

  document.body.appendChild(modal);

  function setStatus(message, type = "info") {
    statusElement.textContent = message;
    statusElement.classList.toggle("is-error", Boolean(message) && type === "error");
    statusElement.classList.toggle("is-success", Boolean(message) && type === "success");
    statusElement.classList.toggle("is-info", Boolean(message) && type === "info");
  }

  function getRemainingCooldown() {
    return Math.max(0, RESEND_COOLDOWN_MS - (Date.now() - lastSentAt));
  }

  function renderCountdown() {
    const remainingSeconds = Math.ceil(getRemainingCooldown() / 1000);
    resendButton.disabled = isSending || remainingSeconds > 0;
    resendButton.setAttribute("aria-disabled", String(resendButton.disabled));
    countdownElement.textContent = remainingSeconds > 0
      ? `يمكنك إعادة إرسال الرابط بعد ${remainingSeconds} ثانية.`
      : "";

    if (remainingSeconds <= 0 && countdownTimer) {
      window.clearInterval(countdownTimer);
      countdownTimer = 0;
    }
  }

  function startCountdown() {
    window.clearInterval(countdownTimer);
    countdownTimer = 0;
    renderCountdown();
    if (getRemainingCooldown() > 0) {
      countdownTimer = window.setInterval(renderCountdown, 1000);
    }
  }

  function setPendingUser(user) {
    const userChanged = pendingUser?.uid !== user?.uid;
    pendingUser = user;
    if (userChanged) {
      const record = readCooldownRecord();
      lastSentAt = record?.uid === user?.uid ? Number(record.sentAt) || 0 : 0;
      setStatus("");
    }
    emailElement.textContent = user?.email || "";
  }

  function show(user, options = {}) {
    if (!user || !requiresEmailVerification(user)) {
      return false;
    }

    setPendingUser(user);
    if (options.message) {
      setStatus(options.message, options.type || "info");
    }
    modal.classList.add("open");
    modal.setAttribute("aria-hidden", "false");
    document.body.classList.add("modal-open");
    startCountdown();
    window.setTimeout(() => checkButton.focus(), 0);
    return true;
  }

  function hide() {
    window.clearInterval(countdownTimer);
    countdownTimer = 0;
    modal.classList.remove("open");
    modal.setAttribute("aria-hidden", "true");
    if (!document.querySelector(".modal-backdrop.open")) {
      document.body.classList.remove("modal-open");
    }
  }

  async function sendVerification(user, { initial = false } = {}) {
    if (!user || auth.currentUser?.uid !== user.uid || isSending) {
      return false;
    }
    if (!initial && getRemainingCooldown() > 0) {
      startCountdown();
      return false;
    }

    show(user);
    isSending = true;
    setButtonBusy(resendButton, true, "جارٍ الإرسال...");
    setStatus("جارٍ إرسال رابط التحقق إلى بريدك...", "info");

    try {
      await sendEmailVerification(user);
      lastSentAt = Date.now();
      writeCooldownRecord(user);
      setStatus("تم إرسال رابط التحقق. تحقق من صندوق الوارد أو البريد غير المرغوب فيه.", "success");
      showToast("تم إرسال رابط التحقق إلى بريدك الإلكتروني.");
      return true;
    } catch (error) {
      console.error("Could not send the Firebase email verification link.", error);
      const message = translateError(error);
      setStatus(message, "error");
      showToast(message, "error");
      return false;
    } finally {
      isSending = false;
      setButtonBusy(resendButton, false);
      startCountdown();
    }
  }

  async function checkVerification() {
    const user = auth.currentUser;
    if (!user || user.uid !== pendingUser?.uid || isChecking) {
      setStatus("انتهت جلسة التحقق. سجّل الدخول مرة أخرى للمتابعة.", "error");
      return false;
    }

    isChecking = true;
    setButtonBusy(checkButton, true, "جارٍ التحقق...");
    setStatus("جارٍ التحقق من حالة البريد الإلكتروني...", "info");

    try {
      await reload(user);
      if (requiresEmailVerification(user)) {
        const message = "لم يتم تأكيد البريد الإلكتروني بعد. افتح رابط التحقق ثم حاول مرة أخرى.";
        setStatus(message, "error");
        showToast(message, "error");
        return false;
      }

      await user.getIdToken(true);
      setStatus("تم تأكيد بريدك الإلكتروني بنجاح.", "success");
      await onVerified(user);
      hide();
      return true;
    } catch (error) {
      console.error("Could not refresh the Firebase email verification state.", error);
      const message = translateError(error);
      setStatus(message, "error");
      showToast(message, "error");
      return false;
    } finally {
      isChecking = false;
      setButtonBusy(checkButton, false);
    }
  }

  resendButton.addEventListener("click", () => {
    void sendVerification(pendingUser);
  });
  checkButton.addEventListener("click", () => {
    void checkVerification();
  });
  closeButton.addEventListener("click", async () => {
    if (isSending || isChecking) {
      return;
    }
    closeButton.disabled = true;
    try {
      await onCancel();
      hide();
    } catch (error) {
      console.error("Could not leave the email verification flow.", error);
      showToast(translateError(error), "error");
    } finally {
      closeButton.disabled = false;
    }
  });

  modal.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      return;
    }
    if (event.key !== "Tab") {
      return;
    }

    const focusable = Array.from(dialog.querySelectorAll(FOCUSABLE_SELECTOR));
    if (!focusable.length) {
      event.preventDefault();
      return;
    }
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  });

  return Object.freeze({
    checkVerification,
    hide,
    sendInitial: (user) => sendVerification(user, { initial: true }),
    show,
  });
}
