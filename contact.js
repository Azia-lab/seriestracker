const modal = document.querySelector("[data-login-modal]");
const openLoginButtons = document.querySelectorAll("[data-open-login]");
const closeLoginButton = document.querySelector("[data-close-login]");
const loginForm = document.querySelector("[data-login-form]");
const menuToggle = document.querySelector(".menu-toggle");
const mainNav = document.querySelector(".main-nav");
const contactForm = document.querySelector("[data-contact-form]");
const contactToast = document.querySelector("[data-contact-toast]");
const contactSubmit = document.querySelector("[data-contact-submit]");
const contactSubmitLabel = document.querySelector("[data-contact-submit-label]");
const contactInputs = Object.fromEntries(
  Array.from(document.querySelectorAll("[data-contact-input]")).map((input) => [input.dataset.contactInput, input])
);
const contactFieldNames = ["name", "email", "type", "subject", "message"];
const CONTACT_COOLDOWN_KEY = "seriesTrackerContactLastSentAt";
const CONTACT_COOLDOWN_MS = 60 * 1000;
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

function getContactError(fieldName) {
  const input = contactInputs[fieldName];
  const value = input?.value.trim() || "";

  if (!value) {
    const requiredMessages = {
      name: "الاسم مطلوب.",
      email: "البريد الإلكتروني مطلوب.",
      type: "اختر نوع الرسالة.",
      subject: "عنوان الرسالة مطلوب.",
      message: "نص الرسالة مطلوب.",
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
    return "يجب أن يكون عنوان الرسالة بين 3 و160 حرفًا.";
  }

  if (fieldName === "message" && (value.length < 10 || value.length > 5000)) {
    return "يجب أن تكون الرسالة بين 10 و5000 حرف.";
  }

  return "";
}

function setContactError(fieldName, message) {
  const field = contactForm?.querySelector(`[data-contact-field="${fieldName}"]`);
  const error = contactForm?.querySelector(`[data-contact-error="${fieldName}"]`);
  const input = contactInputs[fieldName];
  const hasError = Boolean(message);

  field?.classList.toggle("has-error", hasError);
  if (error) error.textContent = message;
  if (hasError) input?.setAttribute("aria-invalid", "true");
  else input?.removeAttribute("aria-invalid");
}

function validateContactField(fieldName) {
  const message = getContactError(fieldName);
  setContactError(fieldName, message);
  return !message;
}

function showContactToast(message, type = "success") {
  if (!contactToast) return;
  const messageElement = contactToast.querySelector("[data-contact-toast-message]");
  if (messageElement) messageElement.textContent = message;
  contactToast.classList.toggle("is-error", type === "error");
  window.clearTimeout(toastTimer);
  contactToast.classList.remove("is-visible");
  window.requestAnimationFrame(() => contactToast.classList.add("is-visible"));
  toastTimer = window.setTimeout(() => contactToast.classList.remove("is-visible"), 3600);
}

function setContactLoading(isLoading) {
  if (!contactSubmit) return;
  contactSubmit.disabled = isLoading;
  contactSubmit.classList.toggle("is-loading", isLoading);
  contactSubmit.setAttribute("aria-busy", String(isLoading));
  contactForm?.setAttribute("aria-busy", String(isLoading));
  if (contactSubmitLabel) {
    contactSubmitLabel.textContent = isLoading ? "جارٍ الإرسال..." : "إرسال الرسالة";
  }
}

function getCooldownRemaining() {
  const lastSentAt = Number(window.localStorage.getItem(CONTACT_COOLDOWN_KEY)) || 0;
  return Math.max(0, CONTACT_COOLDOWN_MS - (Date.now() - lastSentAt));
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

Object.entries(contactInputs).forEach(([fieldName, input]) => {
  const eventName = input.tagName === "SELECT" ? "change" : "input";
  input.addEventListener("blur", () => validateContactField(fieldName));
  input.addEventListener(eventName, () => {
    const field = contactForm?.querySelector(`[data-contact-field="${fieldName}"]`);
    if (field?.classList.contains("has-error")) validateContactField(fieldName);
  });
});

contactForm?.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (contactForm.dataset.submitting === "true") return;

  const isValid = contactFieldNames.map(validateContactField).every(Boolean);
  if (!isValid) {
    contactForm.querySelector('[aria-invalid="true"]')?.focus();
    return;
  }

  if (getCooldownRemaining() > 0) {
    showContactToast("يرجى الانتظار قليلًا قبل إرسال رسالة أخرى.", "error");
    return;
  }

  contactForm.dataset.submitting = "true";
  setContactLoading(true);
  try {
    const service = await getMessageService();
    await service.submitContactMessage({
      name: contactInputs.name.value.trim(),
      email: contactInputs.email.value.trim(),
      type: contactInputs.type.value,
      subject: contactInputs.subject.value.trim(),
      message: contactInputs.message.value.trim(),
    });

    window.localStorage.setItem(CONTACT_COOLDOWN_KEY, String(Date.now()));
    contactForm.reset();
    contactFieldNames.forEach((fieldName) => setContactError(fieldName, ""));
    showContactToast("تم إرسال رسالتك بنجاح.");
  } catch (error) {
    console.error("Could not submit the contact form.", error);
    const message = window.SeriesTrackerMessages?.getErrorMessage?.(error) ||
      "تعذر إرسال الرسالة حاليًا. حاول مرة أخرى.";
    showContactToast(message, "error");
  } finally {
    delete contactForm.dataset.submitting;
    setContactLoading(false);
  }
});

openLoginButtons.forEach((button) => button.addEventListener("click", openModal));
closeLoginButton?.addEventListener("click", closeModal);
loginForm?.addEventListener("submit", (event) => event.preventDefault());
menuToggle?.addEventListener("click", () => {
  const isOpen = mainNav?.classList.toggle("open") || false;
  menuToggle.setAttribute("aria-expanded", String(isOpen));
});
