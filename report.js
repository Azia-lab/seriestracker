const modal = document.querySelector("[data-login-modal]");
const openLoginButtons = document.querySelectorAll("[data-open-login]");
const closeLoginButton = document.querySelector("[data-close-login]");
const loginForm = document.querySelector("[data-login-form]");
const menuToggle = document.querySelector(".menu-toggle");
const mainNav = document.querySelector(".main-nav");
const reportForm = document.querySelector("[data-report-form]");
const reportToast = document.querySelector("[data-report-toast]");
const reportSubmit = document.querySelector("[data-report-submit]");
const reportSubmitLabel = document.querySelector("[data-report-submit-label]");
const reportInputs = Object.fromEntries(
  Array.from(document.querySelectorAll("[data-report-input]")).map((input) => [input.dataset.reportInput, input])
);
const reportFieldNames = ["name", "email", "problemType", "page", "subject", "description"];
const REPORT_COOLDOWN_KEY = "seriesTrackerReportLastSentAt";
const REPORT_COOLDOWN_MS = 60 * 1000;
let toastTimer;

function openModal() {
  modal?.classList.add("open");
  modal?.setAttribute("aria-hidden", "false");
  document.body.classList.add("modal-open");
  closeLoginButton?.focus();
}

function closeModal() {
  modal?.classList.remove("open");
  modal?.setAttribute("aria-hidden", "true");
  document.body.classList.remove("modal-open");
}

function getReportError(fieldName) {
  const input = reportInputs[fieldName];
  const value = input?.value.trim() || "";

  if (!value) {
    const requiredMessages = {
      name: "الاسم مطلوب.",
      email: "البريد الإلكتروني مطلوب.",
      problemType: "اختر نوع المشكلة.",
      page: "اختر الصفحة التي حدثت فيها المشكلة.",
      subject: "عنوان المشكلة مطلوب.",
      description: "وصف المشكلة مطلوب.",
    };
    return requiredMessages[fieldName];
  }

  if (fieldName === "name" && (value.length < 2 || value.length > 100)) {
    return "يجب أن يكون الاسم بين حرفين و100 حرف.";
  }

  if (fieldName === "email" && (value.length > 254 || input.validity.typeMismatch || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value))) {
    return "أدخل بريدًا إلكترونيًا بصيغة صحيحة.";
  }

  if (fieldName === "subject" && (value.length < 3 || value.length > 160)) {
    return "يجب أن يكون عنوان المشكلة بين 3 و160 حرفًا.";
  }

  if (fieldName === "description" && (value.length < 10 || value.length > 5000)) {
    return "يجب أن يكون وصف المشكلة بين 10 و5000 حرف.";
  }

  return "";
}

function setReportError(fieldName, message) {
  const field = reportForm?.querySelector(`[data-report-field="${fieldName}"]`);
  const error = reportForm?.querySelector(`[data-report-error="${fieldName}"]`);
  const input = reportInputs[fieldName];
  const hasError = Boolean(message);
  field?.classList.toggle("has-error", hasError);
  if (error) error.textContent = message;
  if (hasError) input?.setAttribute("aria-invalid", "true");
  else input?.removeAttribute("aria-invalid");
}

function validateReportField(fieldName) {
  const message = getReportError(fieldName);
  setReportError(fieldName, message);
  return !message;
}

function setReportLoading(isLoading) {
  if (!reportSubmit) return;
  reportSubmit.disabled = isLoading;
  reportSubmit.classList.toggle("is-loading", isLoading);
  reportSubmit.setAttribute("aria-busy", String(isLoading));
  reportForm?.setAttribute("aria-busy", String(isLoading));
  if (reportSubmitLabel) {
    reportSubmitLabel.textContent = isLoading ? "جارٍ الإرسال..." : "إرسال البلاغ";
  }
}

function showReportToast(message, type = "success") {
  if (!reportToast) return;
  const messageElement = reportToast.querySelector("[data-report-toast-message]");
  if (messageElement) messageElement.textContent = message;
  reportToast.classList.toggle("is-error", type === "error");
  window.clearTimeout(toastTimer);
  reportToast.classList.remove("is-visible");
  window.requestAnimationFrame(() => reportToast.classList.add("is-visible"));
  toastTimer = window.setTimeout(() => reportToast.classList.remove("is-visible"), 4000);
}

function getCooldownRemaining() {
  const lastSentAt = Number(window.localStorage.getItem(REPORT_COOLDOWN_KEY)) || 0;
  return Math.max(0, REPORT_COOLDOWN_MS - (Date.now() - lastSentAt));
}

function getMessageService() {
  if (window.SeriesTrackerMessages) return Promise.resolve(window.SeriesTrackerMessages);
  return new Promise((resolve, reject) => {
    const timeoutId = window.setTimeout(() => {
      window.removeEventListener("seriestracker:message-service-ready", handleReady);
      reject(new Error("Message service did not become ready."));
    }, 5000);
    const handleReady = () => {
      window.clearTimeout(timeoutId);
      resolve(window.SeriesTrackerMessages);
    };
    window.addEventListener("seriestracker:message-service-ready", handleReady, { once: true });
  });
}

Object.entries(reportInputs).forEach(([fieldName, input]) => {
  const eventName = input.tagName === "SELECT" ? "change" : "input";
  input.addEventListener("blur", () => validateReportField(fieldName));
  input.addEventListener(eventName, () => {
    const field = reportForm?.querySelector(`[data-report-field="${fieldName}"]`);
    if (field?.classList.contains("has-error")) validateReportField(fieldName);
  });
});

reportForm?.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (reportForm.dataset.submitting === "true") return;

  const isValid = reportFieldNames.map(validateReportField).every(Boolean);
  if (!isValid) {
    reportForm.querySelector('[aria-invalid="true"]')?.focus();
    return;
  }

  if (getCooldownRemaining() > 0) {
    showReportToast("يرجى الانتظار قليلًا قبل إرسال بلاغ آخر.", "error");
    return;
  }

  reportForm.dataset.submitting = "true";
  setReportLoading(true);
  try {
    const service = await getMessageService();
    await service.submitBugReport({
      name: reportInputs.name.value.trim(),
      email: reportInputs.email.value.trim(),
      problemType: reportInputs.problemType.value,
      page: reportInputs.page.value,
      subject: reportInputs.subject.value.trim(),
      description: reportInputs.description.value.trim(),
      sourceUrl: window.location.href,
    });

    window.localStorage.setItem(REPORT_COOLDOWN_KEY, String(Date.now()));
    reportForm.reset();
    reportFieldNames.forEach((fieldName) => setReportError(fieldName, ""));
    showReportToast("تم إرسال البلاغ بنجاح، شكرًا لمساعدتك في تحسين الموقع.");
  } catch (error) {
    console.error("Could not submit the bug report.", error);
    const status = Number(error?.status);
    const message = status === 429
      ? "يرجى الانتظار قليلًا قبل إرسال بلاغ آخر."
      : "تعذر إرسال البلاغ حاليًا. حاول مرة أخرى.";
    showReportToast(message, "error");
  } finally {
    delete reportForm.dataset.submitting;
    setReportLoading(false);
  }
});

openLoginButtons.forEach((button) => button.addEventListener("click", openModal));
closeLoginButton?.addEventListener("click", closeModal);
loginForm?.addEventListener("submit", (event) => event.preventDefault());
menuToggle?.addEventListener("click", () => {
  const isOpen = mainNav?.classList.toggle("open") || false;
  menuToggle.setAttribute("aria-expanded", String(isOpen));
});
