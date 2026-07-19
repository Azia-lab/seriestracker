import { reload } from "https://www.gstatic.com/firebasejs/12.15.0/firebase-auth.js";

const ACCOUNT_CHECK_INTERVAL_MS = 30 * 1000;

function createDisabledAccountModal() {
  const template = document.createElement("template");
  template.innerHTML = `
    <div class="modal-backdrop disabled-account-backdrop" data-disabled-account-modal aria-hidden="true">
      <section class="login-modal disabled-account-modal" role="alertdialog" aria-modal="true" aria-labelledby="disabled-account-title" aria-describedby="disabled-account-description">
        <img class="modal-logo" src="logo/weblogo.png" alt="" />
        <h2 id="disabled-account-title">تم تعطيل الحساب</h2>
        <p class="login-intro" id="disabled-account-description">تم تعطيل حسابك بسبب مخالفة قواعد الموقع.</p>
        <button class="primary-btn full-width" type="button" data-disabled-account-logout>
          <span>تسجيل الخروج</span>
        </button>
        <p class="auth-form-status" data-disabled-account-status role="status" aria-live="polite"></p>
      </section>
    </div>
  `;
  return template.content.firstElementChild;
}

export function createDisabledAccountManager({ auth, onLogout, setButtonBusy, translateError }) {
  const modal = createDisabledAccountModal();
  const logoutButton = modal.querySelector("[data-disabled-account-logout]");
  const status = modal.querySelector("[data-disabled-account-status]");
  let activeUid = null;
  let checkTimer = 0;
  let isChecking = false;
  let isDisabled = false;

  document.body.appendChild(modal);

  function syncBodyLock() {
    document.body.classList.toggle("modal-open", Boolean(document.querySelector(".modal-backdrop.open")));
  }

  function show() {
    if (modal.classList.contains("open")) {
      return;
    }
    isDisabled = true;
    status.textContent = "";
    modal.classList.add("open");
    modal.setAttribute("aria-hidden", "false");
    document.body.classList.add("modal-open");
    window.requestAnimationFrame(() => logoutButton.focus());
  }

  function hide() {
    modal.classList.remove("open");
    modal.setAttribute("aria-hidden", "true");
    status.textContent = "";
    syncBodyLock();
  }

  async function checkAccountState() {
    const user = auth.currentUser;
    if (!user || user.uid !== activeUid || isChecking || isDisabled) {
      return;
    }

    isChecking = true;
    try {
      await reload(user);
    } catch (error) {
      if (error?.code === "auth/user-disabled") {
        show();
      }
    } finally {
      isChecking = false;
    }
  }

  function scheduleChecks() {
    window.clearInterval(checkTimer);
    if (!activeUid) {
      return;
    }
    checkTimer = window.setInterval(() => void checkAccountState(), ACCOUNT_CHECK_INTERVAL_MS);
  }

  logoutButton.addEventListener("click", async () => {
    if (logoutButton.dataset.authBusy === "true") {
      return;
    }
    logoutButton.dataset.authBusy = "true";
    setButtonBusy(logoutButton, true, "جارٍ تسجيل الخروج...");
    status.textContent = "";
    try {
      await onLogout();
      hide();
      window.location.assign(new URL("index.html", window.location.href).href);
    } catch (error) {
      status.textContent = translateError(error);
    } finally {
      delete logoutButton.dataset.authBusy;
      setButtonBusy(logoutButton, false);
    }
  });

  modal.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    if (event.key === "Tab") {
      event.preventDefault();
      logoutButton.focus();
    }
  });

  window.addEventListener("focus", () => void checkAccountState());
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") {
      void checkAccountState();
    }
  });

  return Object.freeze({
    setUser(user) {
      activeUid = user?.uid || null;
      isDisabled = false;
      window.clearInterval(checkTimer);
      if (!activeUid) {
        hide();
        return;
      }
      void checkAccountState();
      scheduleChecks();
    },
  });
}
