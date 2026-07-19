import {
  deleteUser,
  EmailAuthProvider,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
  reload,
  updatePassword,
  updateProfile,
  verifyBeforeUpdateEmail,
} from "https://www.gstatic.com/firebasejs/12.15.0/firebase-auth.js";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const USERNAME_PATTERN = /^[A-Za-z][A-Za-z0-9_]*$/;
const USERNAME_CHANGE_NOTE = "يمكنك تغيير اسم المستخدم مرة واحدة كل 30 يومًا.";
const FOCUSABLE_SELECTOR = [
  "button:not([disabled])",
  "input:not([disabled])",
  "a[href]",
  '[tabindex]:not([tabindex="-1"])',
].join(",");

const SETTINGS_VIEWS = {
  home: {
    title: "إعدادات الحساب",
    description: "إدارة معلومات حسابك وخيارات الأمان.",
  },
  name: {
    title: "تعديل اسم المستخدم",
    description: "حدّث الاسم الذي يظهر في حسابك.",
  },
  email: {
    title: "تحديث البريد الإلكتروني",
    description: "سيتم إرسال رابط تحقق إلى بريدك الإلكتروني الجديد لتأكيد التغيير.",
  },
  password: {
    title: "تغيير كلمة المرور",
    description: "استخدم كلمة مرور جديدة وآمنة لحسابك.",
  },
};

function createElementFromHTML(html) {
  const template = document.createElement("template");
  template.innerHTML = html.trim();
  return template.content.firstElementChild;
}

function getEmailUsername(user) {
  return user?.email?.split("@")[0]?.trim() || "";
}

function getDisplayName(user) {
  const profileName = user?.displayName?.trim() || "";
  if (/^[A-Za-z]/.test(profileName)) {
    return profileName;
  }

  const emailName = getEmailUsername(user);
  if (/^[A-Za-z]/.test(emailName)) {
    return emailName;
  }

  return profileName || emailName || "User";
}

function getAccountInitial(user) {
  const displayName = getDisplayName(user);
  const firstCharacter = displayName.charAt(0);
  return /^[A-Za-z]$/.test(firstCharacter) ? firstCharacter.toUpperCase() : "U";
}

function getProviderState(user) {
  const providerIds = new Set(user?.providerData?.map((provider) => provider.providerId) || []);
  const hasPassword = providerIds.has("password");
  const hasGoogle = providerIds.has("google.com");

  return {
    hasGoogle,
    hasPassword,
    isGoogleOnly: hasGoogle && !hasPassword,
  };
}

function setStatus(element, message, type = "error") {
  if (!element) {
    return;
  }

  element.textContent = message;
  element.classList.toggle("is-error", Boolean(message) && type === "error");
  element.classList.toggle("is-success", Boolean(message) && type === "success");
  element.classList.toggle("is-info", Boolean(message) && type === "info");
}

function setFieldError(form, fieldName, message) {
  const field = form?.querySelector(`[data-account-field="${fieldName}"]`);
  const error = form?.querySelector(`[data-account-error="${fieldName}"]`);
  const input = form?.querySelector(`[data-account-input="${fieldName}"]`);
  const hasError = Boolean(message);

  field?.classList.toggle("has-error", hasError);
  if (error) {
    error.textContent = message;
  }
  if (hasError) {
    input?.setAttribute("aria-invalid", "true");
  } else {
    input?.removeAttribute("aria-invalid");
  }
}

function clearFormErrors(form) {
  form?.querySelectorAll("[data-account-field]").forEach((field) => field.classList.remove("has-error"));
  form?.querySelectorAll("[data-account-error]").forEach((error) => {
    error.textContent = "";
  });
  form?.querySelectorAll('[aria-invalid="true"]').forEach((input) => input.removeAttribute("aria-invalid"));
}

function bindPasswordToggles(scope) {
  scope.querySelectorAll("[data-account-password-toggle]").forEach((toggle) => {
    toggle.addEventListener("click", () => {
      const shell = toggle.closest(".password-shell");
      const input = shell?.querySelector("input");
      const icon = toggle.querySelector("img");
      if (!input || !icon) {
        return;
      }

      const shouldShow = input.type === "password";
      input.type = shouldShow ? "text" : "password";
      toggle.setAttribute("aria-pressed", String(shouldShow));
      toggle.setAttribute("aria-label", shouldShow ? "إخفاء كلمة المرور" : "إظهار كلمة المرور");
      icon.src = shouldShow ? "logo/hide.png" : "logo/view.png";
    });
  });
}

function createAccountMenu() {
  return createElementFromHTML(`
    <div class="account-menu" role="menu" aria-label="قائمة الحساب" aria-hidden="true" data-account-menu>
      <div class="account-menu-summary">
        <span class="account-menu-avatar" aria-hidden="true" data-account-menu-initial>U</span>
        <div class="account-menu-identity">
          <strong data-account-menu-name></strong>
          <span data-account-menu-email></span>
        </div>
      </div>
      <div class="account-menu-divider" aria-hidden="true"></div>
      <button class="account-menu-action" type="button" role="menuitem" data-open-account-settings>
        <img src="logo/userw.png" alt="" />
        <span>إعدادات الحساب</span>
      </button>
      <div class="account-menu-divider" aria-hidden="true"></div>
      <button class="account-menu-action account-menu-logout" type="button" role="menuitem" data-account-logout>
        <img src="logo/left-arrow.png" alt="" />
        <span>تسجيل الخروج</span>
      </button>
    </div>
  `);
}

function createSettingsModal() {
  return createElementFromHTML(`
    <div class="modal-backdrop account-settings-backdrop" data-account-settings-modal aria-hidden="true">
      <section class="login-modal account-settings-modal" role="dialog" aria-modal="true" aria-labelledby="account-settings-title">
        <button class="close-modal" type="button" aria-label="إغلاق إعدادات الحساب" data-close-account-settings>×</button>
        <button class="account-modal-back" type="button" aria-label="العودة إلى إعدادات الحساب" data-settings-back-top hidden>
          <img src="logo/right-arrow.png" alt="" />
        </button>
        <img class="modal-logo" src="logo/weblogo.png" alt="" />
        <h2 id="account-settings-title" data-account-settings-title>إعدادات الحساب</h2>
        <p class="login-intro" data-account-settings-description>إدارة معلومات حسابك وخيارات الأمان.</p>

        <div class="account-settings-view" data-account-settings-view="home">
          <div class="account-profile-summary account-profile-card">
            <span class="account-profile-initial" aria-hidden="true" data-settings-initial>U</span>
            <div>
              <strong data-settings-summary-name></strong>
              <span data-settings-summary-email></span>
            </div>
          </div>

          <div class="account-settings-options" aria-label="خيارات إعدادات الحساب">
            <button class="account-settings-option" type="button" data-settings-target="name">
              <img src="logo/userw.png" alt="" />
              <span>تعديل اسم المستخدم</span>
              <img class="account-option-arrow" src="logo/left-arrow.png" alt="" />
            </button>
            <button class="account-settings-option" type="button" data-settings-target="email">
              <img src="logo/email.png" alt="" />
              <span>تحديث البريد الإلكتروني</span>
              <img class="account-option-arrow" src="logo/left-arrow.png" alt="" />
            </button>
            <button class="account-settings-option" type="button" data-settings-target="password">
              <img src="logo/password.png" alt="" />
              <span>تغيير كلمة المرور</span>
              <img class="account-option-arrow" src="logo/left-arrow.png" alt="" />
            </button>
            <div class="account-menu-divider" aria-hidden="true"></div>
            <button class="account-settings-option account-settings-delete" type="button" data-open-delete-account>
              <img src="logo/minus-sign.png" alt="" />
              <span>حذف الحساب</span>
              <img class="account-option-arrow" src="logo/left-arrow.png" alt="" />
            </button>
          </div>
        </div>

        <div class="account-settings-view" data-account-settings-view="name" hidden>
          <div class="account-current-value">
            <span>اسم المستخدم الحالي</span>
            <strong data-current-account-name></strong>
          </div>
          <p class="account-provider-note" data-username-change-note>${USERNAME_CHANGE_NOTE}</p>
          <form class="account-form" data-account-name-form novalidate>
            <label class="field-label" data-account-field="displayName">
              <span>اسم المستخدم الجديد</span>
              <span class="input-shell">
                <img class="input-icon" src="logo/user.png" alt="" />
                <input type="text" autocomplete="username" maxlength="32" data-account-input="displayName" aria-describedby="account-name-error" />
              </span>
              <small class="field-error" id="account-name-error" data-account-error="displayName" aria-live="polite"></small>
            </label>
            <div class="account-form-actions">
              <button class="primary-btn" type="submit" data-account-name-submit><span>حفظ</span></button>
              <button class="ghost-btn" type="button" data-settings-back-home><span>إلغاء</span></button>
            </div>
            <p class="auth-form-status" data-account-name-status role="status" aria-live="polite"></p>
          </form>
        </div>

        <div class="account-settings-view" data-account-settings-view="email" hidden>
          <div class="account-current-value">
            <span>البريد الإلكتروني الحالي</span>
            <strong data-current-account-email></strong>
          </div>
          <p class="account-provider-note" data-email-provider-note hidden></p>
          <form class="account-form" data-account-email-form novalidate>
            <div data-email-edit-controls>
              <label class="field-label" data-account-field="email">
                <span>البريد الإلكتروني الجديد</span>
                <span class="input-shell">
                  <img class="input-icon" src="logo/email.png" alt="" />
                  <input type="email" autocomplete="email" data-account-input="email" aria-describedby="account-email-error" />
                </span>
                <small class="field-error" id="account-email-error" data-account-error="email" aria-live="polite"></small>
              </label>
              <label class="field-label account-reauth-field" data-account-field="emailPassword" data-email-password-field hidden>
                <span>كلمة المرور الحالية</span>
                <span class="input-shell password-shell">
                  <img class="input-icon" src="logo/password.png" alt="" />
                  <input type="password" autocomplete="current-password" data-account-input="emailPassword" aria-describedby="account-email-password-error" />
                  <button class="toggle-password" type="button" data-account-password-toggle aria-label="إظهار كلمة المرور" aria-pressed="false"><img src="logo/view.png" alt="" /></button>
                </span>
                <small class="field-error" id="account-email-password-error" data-account-error="emailPassword" aria-live="polite"></small>
              </label>
            </div>
            <div class="account-form-actions">
              <button class="primary-btn" type="submit" data-account-email-submit><span>إرسال رابط التحقق</span></button>
              <button class="ghost-btn" type="button" data-settings-back-home><span>إلغاء</span></button>
            </div>
            <p class="auth-form-status" data-account-email-status role="status" aria-live="polite"></p>
          </form>
        </div>

        <div class="account-settings-view" data-account-settings-view="password" hidden>
          <p class="account-provider-note" data-password-provider-note hidden></p>
          <form class="account-form" data-change-password-form novalidate>
            <div data-password-edit-controls>
              <label class="field-label" data-account-field="currentPassword">
                <span>كلمة المرور الحالية</span>
                <span class="input-shell password-shell">
                  <img class="input-icon" src="logo/password.png" alt="" />
                  <input type="password" autocomplete="current-password" data-account-input="currentPassword" aria-describedby="account-current-password-error" />
                  <button class="toggle-password" type="button" data-account-password-toggle aria-label="إظهار كلمة المرور" aria-pressed="false"><img src="logo/view.png" alt="" /></button>
                </span>
                <small class="field-error" id="account-current-password-error" data-account-error="currentPassword" aria-live="polite"></small>
              </label>
              <label class="field-label" data-account-field="newPassword">
                <span>كلمة المرور الجديدة</span>
                <span class="input-shell password-shell">
                  <img class="input-icon" src="logo/password.png" alt="" />
                  <input type="password" autocomplete="new-password" minlength="8" data-account-input="newPassword" aria-describedby="account-new-password-error" />
                  <button class="toggle-password" type="button" data-account-password-toggle aria-label="إظهار كلمة المرور" aria-pressed="false"><img src="logo/view.png" alt="" /></button>
                </span>
                <small class="field-error" id="account-new-password-error" data-account-error="newPassword" aria-live="polite"></small>
              </label>
              <label class="field-label" data-account-field="confirmPassword">
                <span>تأكيد كلمة المرور الجديدة</span>
                <span class="input-shell password-shell">
                  <img class="input-icon" src="logo/password.png" alt="" />
                  <input type="password" autocomplete="new-password" minlength="8" data-account-input="confirmPassword" aria-describedby="account-confirm-password-error" />
                  <button class="toggle-password" type="button" data-account-password-toggle aria-label="إظهار كلمة المرور" aria-pressed="false"><img src="logo/view.png" alt="" /></button>
                </span>
                <small class="field-error" id="account-confirm-password-error" data-account-error="confirmPassword" aria-live="polite"></small>
              </label>
            </div>
            <div class="account-form-actions">
              <button class="primary-btn" type="submit" data-change-password-submit><span>تغيير كلمة المرور</span></button>
              <button class="ghost-btn" type="button" data-settings-back-home><span>إلغاء</span></button>
            </div>
            <p class="auth-form-status" data-change-password-status role="status" aria-live="polite"></p>
          </form>
        </div>
      </section>
    </div>
  `);
}

function createDeleteModal() {
  return createElementFromHTML(`
    <div class="modal-backdrop account-delete-backdrop" data-delete-account-modal aria-hidden="true">
      <section class="login-modal account-delete-modal" role="alertdialog" aria-modal="true" aria-labelledby="delete-account-title" aria-describedby="delete-account-description">
        <button class="close-modal" type="button" aria-label="إغلاق نافذة حذف الحساب" data-close-delete-account>×</button>
        <button class="account-modal-back" type="button" aria-label="العودة إلى إعدادات الحساب" data-back-from-delete>
          <img src="logo/right-arrow.png" alt="" />
        </button>
        <img class="modal-logo" src="logo/weblogo.png" alt="" />
        <h2 id="delete-account-title">حذف الحساب</h2>
        <p class="login-intro" id="delete-account-description">هذا الإجراء نهائي ولا يمكن التراجع عنه. سيتم حذف حسابك نهائيًا.</p>
        <form class="account-form" data-delete-account-form novalidate>
          <label class="field-label" data-account-field="deletePassword" data-delete-password-field>
            <span>كلمة المرور الحالية</span>
            <span class="input-shell password-shell">
              <img class="input-icon" src="logo/password.png" alt="" />
              <input type="password" autocomplete="current-password" data-account-input="deletePassword" aria-describedby="delete-password-error" />
              <button class="toggle-password" type="button" data-account-password-toggle aria-label="إظهار كلمة المرور" aria-pressed="false"><img src="logo/view.png" alt="" /></button>
            </span>
            <small class="field-error" id="delete-password-error" data-account-error="deletePassword" aria-live="polite"></small>
          </label>
          <p class="account-provider-note" data-delete-google-note hidden>سيُطلب منك تأكيد الهوية من خلال Google قبل حذف الحساب.</p>
          <div class="account-delete-actions">
            <button class="ghost-btn" type="button" data-cancel-delete-account><span>إلغاء</span></button>
            <button class="account-danger-button account-danger-primary" type="submit" data-confirm-delete-account><span>حذف الحساب</span></button>
          </div>
          <p class="auth-form-status" data-delete-account-status role="status" aria-live="polite"></p>
        </form>
      </section>
    </div>
  `);
}

function createLogoutModal() {
  return createElementFromHTML(`
    <div class="modal-backdrop account-logout-backdrop" data-logout-confirm-modal aria-hidden="true">
      <section class="login-modal account-logout-modal" role="alertdialog" aria-modal="true" aria-labelledby="logout-confirm-title" aria-describedby="logout-confirm-description">
        <img class="modal-logo" src="logo/weblogo.png" alt="" />
        <h2 id="logout-confirm-title">تسجيل الخروج</h2>
        <p class="login-intro" id="logout-confirm-description">هل أنت متأكد أنك تريد تسجيل الخروج؟</p>
        <div class="account-form-actions account-logout-actions">
          <button class="ghost-btn" type="button" data-cancel-logout><span>إلغاء</span></button>
          <button class="primary-btn" type="button" data-confirm-logout><span>تسجيل الخروج</span></button>
        </div>
        <p class="auth-form-status" data-logout-status role="status" aria-live="polite"></p>
      </section>
    </div>
  `);
}

export function createAccountManager({
  googleProvider,
  showToast,
  translateError,
  setButtonBusy,
  onLogout,
  onUpdateUsername,
  onGetUsernameChangeStatus,
}) {
  const controls = new Map();
  const settingsModal = createSettingsModal();
  const deleteModal = createDeleteModal();
  const logoutModal = createLogoutModal();
  const returnFocusTargets = new WeakMap();
  const nameForm = settingsModal.querySelector("[data-account-name-form]");
  const emailForm = settingsModal.querySelector("[data-account-email-form]");
  const passwordForm = settingsModal.querySelector("[data-change-password-form]");
  const deleteForm = deleteModal.querySelector("[data-delete-account-form]");
  let currentUser = null;
  let openControl = null;
  let pendingEmail = "";
  let awaitingEmail = "";
  let usernameChangeAllowed = false;

  document.body.append(settingsModal, deleteModal, logoutModal);
  bindPasswordToggles(settingsModal);
  bindPasswordToggles(deleteModal);

  function ensureControl(button) {
    if (controls.has(button)) {
      return controls.get(button);
    }

    const wrapper = document.createElement("div");
    const accountButton = document.createElement("button");
    const menu = createAccountMenu();
    const icon = button.querySelector("img");
    const label = button.querySelector("span");
    wrapper.className = "account-control";
    accountButton.className = "account-button";
    accountButton.type = "button";
    accountButton.hidden = true;
    accountButton.dataset.accountTrigger = "";
    accountButton.setAttribute("aria-haspopup", "menu");
    accountButton.setAttribute("aria-expanded", "false");
    accountButton.innerHTML = '<span class="account-button-initial" aria-hidden="true">U</span>';
    button.insertAdjacentElement("beforebegin", wrapper);
    wrapper.append(button, accountButton, menu);

    const control = {
      loginButton: button,
      accountButton,
      icon,
      label,
      menu,
      wrapper,
      originalClassName: button.className,
      originalIcon: icon?.getAttribute("src") || "logo/userw.png",
      originalLabel: label?.textContent || "تسجيل دخول",
      originalLabelClass: label?.className || "",
    };

    accountButton.addEventListener("click", (event) => {
      if (!currentUser) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      toggleMenu(control);
    });
    menu.querySelector("[data-open-account-settings]").addEventListener("click", () => openAccountSettings(accountButton));
    menu.querySelector("[data-account-logout]").addEventListener("click", (event) => openLogoutConfirmation(event.currentTarget));
    menu.addEventListener("keydown", handleMenuKeydown);
    controls.set(button, control);
    return control;
  }

  function updateControl(control) {
    const { loginButton, accountButton, icon, label, menu, wrapper } = control;
    wrapper.closest(".header-actions")?.classList.toggle("has-authenticated-account", Boolean(currentUser));
    if (!currentUser) {
      closeMenu(control, false);
      wrapper.classList.remove("is-authenticated");
      loginButton.hidden = false;
      accountButton.hidden = true;
      loginButton.className = control.originalClassName;
      loginButton.dataset.authAction = "login";
      loginButton.setAttribute("aria-label", "تسجيل الدخول");
      loginButton.title = "";
      if (label) {
        label.className = control.originalLabelClass;
        label.textContent = control.originalLabel;
      }
      if (icon) {
        icon.hidden = false;
        icon.src = control.originalIcon;
      }
      return;
    }

    const displayName = getDisplayName(currentUser);
    const initial = getAccountInitial(currentUser);
    wrapper.classList.add("is-authenticated");
    loginButton.hidden = true;
    accountButton.hidden = false;
    accountButton.setAttribute("aria-expanded", String(menu.classList.contains("is-open")));
    accountButton.setAttribute("aria-label", `فتح قائمة حساب ${displayName}`);
    accountButton.title = displayName;
    accountButton.querySelector(".account-button-initial").textContent = initial;

    menu.querySelector("[data-account-menu-initial]").textContent = initial;
    menu.querySelector("[data-account-menu-name]").textContent = displayName;
    menu.querySelector("[data-account-menu-email]").textContent = currentUser.email || "لا يوجد بريد إلكتروني";
  }

  function syncUserInterface() {
    document.querySelectorAll("[data-open-login]").forEach((button) => updateControl(ensureControl(button)));
    if (settingsModal.classList.contains("open") && currentUser) {
      updateSettingsSummary();
    }
  }

  function positionMenu(control) {
    const menu = control.menu;
    menu.style.setProperty("--account-menu-shift-x", "0px");
    window.requestAnimationFrame(() => {
      const rect = menu.getBoundingClientRect();
      const edge = 10;
      let shift = 0;
      if (rect.left < edge) {
        shift = edge - rect.left;
      } else if (rect.right > window.innerWidth - edge) {
        shift = window.innerWidth - edge - rect.right;
      }
      menu.style.setProperty("--account-menu-shift-x", `${shift}px`);
    });
  }

  function openMenu(control, focusFirst = false) {
    if (!currentUser) {
      return;
    }
    if (openControl && openControl !== control) {
      closeMenu(openControl, false);
    }
    openControl = control;
    control.menu.classList.add("is-open");
    control.menu.setAttribute("aria-hidden", "false");
    control.accountButton.setAttribute("aria-expanded", "true");
    positionMenu(control);
    if (focusFirst) {
      window.requestAnimationFrame(() => control.menu.querySelector('[role="menuitem"]')?.focus());
    }
  }

  function closeMenu(control = openControl, restoreFocus = false) {
    if (!control) {
      return;
    }
    control.menu.classList.remove("is-open");
    control.menu.setAttribute("aria-hidden", "true");
    if (currentUser) {
      control.accountButton.setAttribute("aria-expanded", "false");
    }
    if (openControl === control) {
      openControl = null;
    }
    if (restoreFocus) {
      control.accountButton.focus();
    }
  }

  function toggleMenu(control) {
    if (control.menu.classList.contains("is-open")) {
      closeMenu(control, false);
    } else {
      openMenu(control, false);
    }
  }

  function handleMenuKeydown(event) {
    const items = Array.from(event.currentTarget.querySelectorAll('[role="menuitem"]'));
    const currentIndex = items.indexOf(document.activeElement);
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) {
      return;
    }
    event.preventDefault();
    let nextIndex = 0;
    if (event.key === "End") {
      nextIndex = items.length - 1;
    } else if (event.key === "ArrowDown") {
      nextIndex = (currentIndex + 1 + items.length) % items.length;
    } else if (event.key === "ArrowUp") {
      nextIndex = (currentIndex - 1 + items.length) % items.length;
    }
    items[nextIndex]?.focus();
  }

  function syncBodyLock() {
    document.body.classList.toggle("modal-open", Boolean(document.querySelector(".modal-backdrop.open")));
  }

  function getFocusableElements(modal) {
    return Array.from(modal.querySelectorAll(FOCUSABLE_SELECTOR)).filter((element) => {
      return !element.hidden && element.getClientRects().length > 0;
    });
  }

  function openModal(modal, returnFocus, initialFocusSelector) {
    returnFocusTargets.set(modal, returnFocus || document.activeElement);
    modal.classList.add("open");
    modal.setAttribute("aria-hidden", "false");
    document.body.classList.add("modal-open");
    window.requestAnimationFrame(() => {
      const initialFocus = initialFocusSelector ? modal.querySelector(initialFocusSelector) : null;
      (initialFocus || getFocusableElements(modal)[0])?.focus();
    });
  }

  function closeModal(modal, restoreFocus = true) {
    modal.classList.remove("open");
    modal.setAttribute("aria-hidden", "true");
    syncBodyLock();
    if (restoreFocus) {
      returnFocusTargets.get(modal)?.focus?.();
    }
  }

  function updateSettingsSummary() {
    if (!currentUser) {
      return;
    }
    settingsModal.querySelector("[data-settings-initial]").textContent = getAccountInitial(currentUser);
    settingsModal.querySelector("[data-settings-summary-name]").textContent = getDisplayName(currentUser);
    settingsModal.querySelector("[data-settings-summary-email]").textContent = currentUser.email || "لا يوجد بريد إلكتروني";
    settingsModal.querySelector("[data-current-account-name]").textContent = getDisplayName(currentUser);
    settingsModal.querySelector("[data-current-account-email]").textContent = currentUser.email || "لا يوجد بريد إلكتروني";
  }

  function showSettingsView(viewName, moveFocus = true) {
    const viewConfig = SETTINGS_VIEWS[viewName] || SETTINGS_VIEWS.home;
    settingsModal.querySelector("[data-settings-back-top]").hidden = viewName === "home";
    settingsModal.querySelector("[data-account-settings-title]").textContent = viewConfig.title;
    settingsModal.querySelector("[data-account-settings-description]").textContent = viewConfig.description;
    settingsModal.querySelectorAll("[data-account-settings-view]").forEach((view) => {
      view.hidden = view.dataset.accountSettingsView !== viewName;
    });

    if (!moveFocus) {
      return;
    }
    const activeView = settingsModal.querySelector(`[data-account-settings-view="${viewName}"]`);
    window.requestAnimationFrame(() => getFocusableElements(activeView)[0]?.focus());
  }

  function resetSettingsForms() {
    [nameForm, emailForm, passwordForm].forEach((form) => {
      form.reset();
      clearFormErrors(form);
      form.querySelectorAll(".auth-form-status").forEach((status) => setStatus(status, ""));
    });
    settingsModal.querySelector("[data-email-password-field]").hidden = true;
    pendingEmail = "";
  }

  function populateSettings() {
    if (!currentUser) {
      return;
    }

    resetSettingsForms();
    updateSettingsSummary();
    nameForm.querySelector('[data-account-input="displayName"]').value = getDisplayName(currentUser);

    const providers = getProviderState(currentUser);
    const emailControls = settingsModal.querySelector("[data-email-edit-controls]");
    const emailSubmit = settingsModal.querySelector("[data-account-email-submit]");
    const emailNote = settingsModal.querySelector("[data-email-provider-note]");
    emailControls.hidden = !providers.hasPassword;
    emailSubmit.hidden = !providers.hasPassword;
    emailNote.hidden = providers.hasPassword;
    emailNote.textContent = providers.isGoogleOnly
      ? "يُدار البريد الإلكتروني لهذا الحساب بواسطة Google، ولا يمكن تغييره من هنا."
      : "طريقة تسجيل الدخول الحالية لا تدعم تغيير البريد الإلكتروني من هنا.";

    const passwordControls = settingsModal.querySelector("[data-password-edit-controls]");
    const passwordSubmit = settingsModal.querySelector("[data-change-password-submit]");
    const passwordNote = settingsModal.querySelector("[data-password-provider-note]");
    passwordControls.hidden = !providers.hasPassword;
    passwordSubmit.hidden = !providers.hasPassword;
    passwordNote.hidden = providers.hasPassword;
    passwordNote.textContent = providers.isGoogleOnly
      ? "هذا الحساب مسجل بواسطة Google ولا يملك كلمة مرور مرتبطة بالموقع."
      : "طريقة تسجيل الدخول الحالية لا تدعم تغيير كلمة المرور من هنا.";

    showSettingsView("home", false);
  }

  function formatUsernameChangeDate(date) {
    if (!(date instanceof Date) || !Number.isFinite(date.getTime())) {
      return "";
    }
    return new Intl.DateTimeFormat("ar-SA", { dateStyle: "medium" }).format(date);
  }

  async function refreshUsernameChangeAvailability() {
    const userAtRequest = currentUser;
    const input = nameForm.querySelector('[data-account-input="displayName"]');
    const button = nameForm.querySelector("[data-account-name-submit]");
    const note = settingsModal.querySelector("[data-username-change-note]");
    usernameChangeAllowed = false;
    input.disabled = true;
    button.disabled = true;
    note.textContent = "جارٍ التحقق من إمكانية تغيير اسم المستخدم...";

    try {
      const status = await onGetUsernameChangeStatus(userAtRequest);
      if (!currentUser || currentUser.uid !== userAtRequest?.uid) {
        return false;
      }

      usernameChangeAllowed = Boolean(status?.canChange);
      if (usernameChangeAllowed) {
        input.disabled = false;
        button.disabled = false;
        note.textContent = USERNAME_CHANGE_NOTE;
        return true;
      }

      const availableDate = formatUsernameChangeDate(status?.nextAllowedAt);
      note.textContent = availableDate
        ? `يمكنك تغيير اسم المستخدم مرة أخرى ابتداءً من ${availableDate}.`
        : USERNAME_CHANGE_NOTE;
      return false;
    } catch (error) {
      console.error("Could not read the username change availability.", error);
      note.textContent = "تعذر التحقق من موعد تغيير اسم المستخدم حاليًا. حاول مرة أخرى لاحقًا.";
      return false;
    }
  }

  async function refreshCurrentUser() {
    if (!currentUser) {
      return;
    }
    try {
      await reload(currentUser);
      syncUserInterface();
      updateSettingsSummary();
      if (awaitingEmail && currentUser.email?.toLowerCase() === awaitingEmail.toLowerCase()) {
        awaitingEmail = "";
        setStatus(settingsModal.querySelector("[data-account-email-status]"), "تم تحديث البريد الإلكتروني بنجاح.", "success");
        showToast("تم تحديث البريد الإلكتروني بنجاح.");
      }
    } catch {
      // Authentication state changes handle expired or externally removed sessions.
    }
  }

  function openAccountSettings(trigger) {
    if (!currentUser) {
      return;
    }
    closeMenu(openControl, false);
    populateSettings();
    openModal(settingsModal, trigger, "[data-settings-target]");
    void refreshCurrentUser();
  }

  function closeSettings(restoreFocus = true, force = false) {
    if (deleteModal.classList.contains("open")) {
      if (deleteModal.dataset.authBusy === "true" && !force) {
        return;
      }
      closeDelete(false, force);
    }
    resetSettingsForms();
    showSettingsView("home", false);
    closeModal(settingsModal, restoreFocus);
  }

  function setDeleteBusy(isBusy) {
    deleteModal.dataset.authBusy = isBusy ? "true" : "false";
    deleteModal.querySelectorAll("[data-close-delete-account], [data-back-from-delete], [data-cancel-delete-account]").forEach((button) => {
      button.disabled = isBusy;
    });
  }

  function resetDeleteModal() {
    deleteForm.reset();
    clearFormErrors(deleteForm);
    setStatus(deleteModal.querySelector("[data-delete-account-status]"), "");
  }

  function openDelete() {
    if (!currentUser) {
      return;
    }

    resetDeleteModal();
    setDeleteBusy(false);
    const providers = getProviderState(currentUser);
    deleteModal.querySelector("[data-delete-password-field]").hidden = !providers.hasPassword;
    deleteModal.querySelector("[data-delete-google-note]").hidden = providers.hasPassword;
    settingsModal.inert = true;
    settingsModal.setAttribute("aria-hidden", "true");
    openModal(deleteModal, settingsModal.querySelector("[data-open-delete-account]"), providers.hasPassword ? '[data-account-input="deletePassword"]' : "[data-confirm-delete-account]");
  }

  function closeDelete(restoreFocus = true, force = false) {
    if (deleteModal.dataset.authBusy === "true" && !force) {
      return;
    }
    resetDeleteModal();
    closeModal(deleteModal, restoreFocus);
    settingsModal.inert = false;
    if (settingsModal.classList.contains("open")) {
      settingsModal.setAttribute("aria-hidden", "false");
    }
  }

  function setLogoutBusy(isBusy) {
    logoutModal.dataset.authBusy = isBusy ? "true" : "false";
    logoutModal.querySelector("[data-cancel-logout]").disabled = isBusy;
  }

  function closeLogoutConfirmation(restoreFocus = true, force = false) {
    if (logoutModal.dataset.authBusy === "true" && !force) {
      return;
    }
    setStatus(logoutModal.querySelector("[data-logout-status]"), "");
    closeModal(logoutModal, restoreFocus);
  }

  function openLogoutConfirmation(button) {
    if (!currentUser || logoutModal.classList.contains("open")) {
      return;
    }
    const returnFocus = openControl?.accountButton || button;
    closeMenu(openControl, false);
    setLogoutBusy(false);
    setStatus(logoutModal.querySelector("[data-logout-status]"), "");
    openModal(logoutModal, returnFocus, "[data-confirm-logout]");
  }

  async function confirmLogout(button) {
    if (!currentUser || logoutModal.dataset.authBusy === "true") {
      return;
    }
    setLogoutBusy(true);
    button.dataset.authBusy = "true";
    setButtonBusy(button, true, "جارٍ تسجيل الخروج...");
    try {
      await onLogout();
      closeLogoutConfirmation(false, true);
    } catch (error) {
      setStatus(logoutModal.querySelector("[data-logout-status]"), translateError(error));
    } finally {
      delete button.dataset.authBusy;
      setButtonBusy(button, false);
      setLogoutBusy(false);
    }
  }

  settingsModal.querySelectorAll("[data-settings-target]").forEach((button) => {
    button.addEventListener("click", () => {
      showSettingsView(button.dataset.settingsTarget);
      if (button.dataset.settingsTarget === "name") {
        void refreshUsernameChangeAvailability();
      }
    });
  });
  settingsModal.querySelectorAll("[data-settings-back-home], [data-settings-back-top]").forEach((button) => {
    button.addEventListener("click", () => {
      resetSettingsForms();
      nameForm.querySelector('[data-account-input="displayName"]').value = getDisplayName(currentUser);
      showSettingsView("home", true);
    });
  });

  nameForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!currentUser || nameForm.dataset.authBusy === "true") {
      return;
    }

    const input = nameForm.querySelector('[data-account-input="displayName"]');
    const status = settingsModal.querySelector("[data-account-name-status]");
    const button = nameForm.querySelector("[data-account-name-submit]");
    const displayName = input.value.trim();
    input.value = displayName;
    clearFormErrors(nameForm);
    setStatus(status, "");

    if (!displayName) {
      setFieldError(nameForm, "displayName", "اسم المستخدم مطلوب.");
    } else if (!/^[A-Za-z]/.test(displayName)) {
      setFieldError(nameForm, "displayName", "يجب أن يبدأ اسم المستخدم بحرف إنجليزي.");
    } else if (!USERNAME_PATTERN.test(displayName)) {
      setFieldError(nameForm, "displayName", "يسمح فقط بالحروف الإنجليزية والأرقام والشرطة السفلية.");
    } else if (displayName.length < 4) {
      setFieldError(nameForm, "displayName", "يجب ألا يقل اسم المستخدم عن 4 أحرف.");
    }

    if (input.getAttribute("aria-invalid") === "true") {
      input.focus();
      return;
    }

    if (!usernameChangeAllowed) {
      setStatus(status, "لا يمكنك تغيير اسم المستخدم قبل انتهاء مدة الثلاثين يومًا.", "info");
      return;
    }

    nameForm.dataset.authBusy = "true";
    setButtonBusy(button, true, "جارٍ الحفظ...");
    try {
      const changeStatus = await onGetUsernameChangeStatus(currentUser);
      if (!changeStatus?.canChange) {
        usernameChangeAllowed = false;
        const availableDate = formatUsernameChangeDate(changeStatus?.nextAllowedAt);
        settingsModal.querySelector("[data-username-change-note]").textContent = availableDate
          ? `يمكنك تغيير اسم المستخدم مرة أخرى ابتداءً من ${availableDate}.`
          : USERNAME_CHANGE_NOTE;
        setStatus(status, "لم تنتهِ مدة الثلاثين يومًا بعد.", "info");
        return;
      }

      await updateProfile(currentUser, { displayName });

      try {
        await onUpdateUsername(currentUser, displayName);
      } catch (firestoreError) {
        console.error("Authentication displayName updated, but the Firestore username sync failed.", firestoreError);
        syncUserInterface();
        updateSettingsSummary();
        setStatus(status, "تم تحديث اسم الحساب، لكن تعذرت مزامنة الاسم مع بياناتك. حاول مرة أخرى.");
        return;
      }

      syncUserInterface();
      updateSettingsSummary();
      usernameChangeAllowed = false;
      showSettingsView("home", true);
      showToast("تم تحديث اسم المستخدم بنجاح.");
    } catch (error) {
      setStatus(status, translateError(error));
    } finally {
      delete nameForm.dataset.authBusy;
      setButtonBusy(button, false);
      if (!usernameChangeAllowed) {
        button.disabled = true;
      }
    }
  });

  async function sendEmailChangeVerification(newEmail) {
    await verifyBeforeUpdateEmail(currentUser, newEmail);
    awaitingEmail = newEmail;
    pendingEmail = "";
    settingsModal.querySelector("[data-email-password-field]").hidden = true;
    emailForm.querySelector('[data-account-input="emailPassword"]').value = "";
    setStatus(
      settingsModal.querySelector("[data-account-email-status]"),
      "تم إرسال رابط التحقق. سيتغير البريد بعد فتح الرابط وإكمال التحقق.",
      "info"
    );
    showToast("تم إرسال رابط التحقق إلى البريد الإلكتروني الجديد.");
  }

  emailForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!currentUser || emailForm.dataset.authBusy === "true") {
      return;
    }

    const providers = getProviderState(currentUser);
    const emailInput = emailForm.querySelector('[data-account-input="email"]');
    const passwordInput = emailForm.querySelector('[data-account-input="emailPassword"]');
    const passwordField = settingsModal.querySelector("[data-email-password-field]");
    const status = settingsModal.querySelector("[data-account-email-status]");
    const button = emailForm.querySelector("[data-account-email-submit]");
    const newEmail = emailInput.value.trim();
    emailInput.value = newEmail;
    clearFormErrors(emailForm);
    setStatus(status, "");

    if (!providers.hasPassword) {
      setStatus(status, "يُدار البريد الإلكتروني لهذا الحساب بواسطة مزود تسجيل الدخول الحالي.");
      return;
    }
    if (!newEmail) {
      setFieldError(emailForm, "email", "البريد الإلكتروني الجديد مطلوب.");
    } else if (!EMAIL_PATTERN.test(newEmail)) {
      setFieldError(emailForm, "email", "أدخل بريدًا إلكترونيًا بصيغة صحيحة.");
    } else if (newEmail.toLowerCase() === currentUser.email?.toLowerCase()) {
      setFieldError(emailForm, "email", "أدخل بريدًا إلكترونيًا مختلفًا عن البريد الحالي.");
    }
    if (emailInput.getAttribute("aria-invalid") === "true") {
      emailInput.focus();
      return;
    }

    if (!passwordField.hidden && !passwordInput.value) {
      setFieldError(emailForm, "emailPassword", "كلمة المرور الحالية مطلوبة.");
      passwordInput.focus();
      return;
    }

    emailForm.dataset.authBusy = "true";
    setButtonBusy(button, true, "جارٍ الإرسال...");
    try {
      if (!passwordField.hidden) {
        const credential = EmailAuthProvider.credential(currentUser.email, passwordInput.value);
        await reauthenticateWithCredential(currentUser, credential);
      }
      await sendEmailChangeVerification(pendingEmail || newEmail);
    } catch (error) {
      if (error?.code === "auth/requires-recent-login") {
        pendingEmail = newEmail;
        passwordField.hidden = false;
        setStatus(status, "أدخل كلمة المرور الحالية لتأكيد هويتك.", "info");
        window.requestAnimationFrame(() => passwordInput.focus());
      } else if (["auth/invalid-credential", "auth/wrong-password"].includes(error?.code)) {
        setFieldError(emailForm, "emailPassword", "كلمة المرور الحالية غير صحيحة.");
        passwordInput.focus();
      } else {
        setStatus(status, translateError(error));
      }
    } finally {
      delete emailForm.dataset.authBusy;
      setButtonBusy(button, false);
    }
  });

  passwordForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!currentUser || passwordForm.dataset.authBusy === "true") {
      return;
    }

    const providers = getProviderState(currentUser);
    const currentInput = passwordForm.querySelector('[data-account-input="currentPassword"]');
    const newInput = passwordForm.querySelector('[data-account-input="newPassword"]');
    const confirmInput = passwordForm.querySelector('[data-account-input="confirmPassword"]');
    const status = settingsModal.querySelector("[data-change-password-status]");
    const button = passwordForm.querySelector("[data-change-password-submit]");
    clearFormErrors(passwordForm);
    setStatus(status, "");

    if (!providers.hasPassword || !currentUser.email) {
      setStatus(status, "هذا الحساب لا يملك كلمة مرور مرتبطة بالموقع.");
      return;
    }
    if (!currentInput.value) {
      setFieldError(passwordForm, "currentPassword", "كلمة المرور الحالية مطلوبة.");
    }
    if (!newInput.value) {
      setFieldError(passwordForm, "newPassword", "كلمة المرور الجديدة مطلوبة.");
    } else if (newInput.value.length < 8) {
      setFieldError(passwordForm, "newPassword", "يجب ألا تقل كلمة المرور الجديدة عن 8 أحرف.");
    }
    if (!confirmInput.value) {
      setFieldError(passwordForm, "confirmPassword", "تأكيد كلمة المرور مطلوب.");
    } else if (newInput.value !== confirmInput.value) {
      setFieldError(passwordForm, "confirmPassword", "كلمتا المرور غير متطابقتين.");
    }
    const firstInvalid = passwordForm.querySelector('[aria-invalid="true"]');
    if (firstInvalid) {
      firstInvalid.focus();
      return;
    }

    passwordForm.dataset.authBusy = "true";
    setButtonBusy(button, true, "جارٍ تغيير كلمة المرور...");
    try {
      const credential = EmailAuthProvider.credential(currentUser.email, currentInput.value);
      await reauthenticateWithCredential(currentUser, credential);
      await updatePassword(currentUser, newInput.value);
      resetSettingsForms();
      showSettingsView("home", true);
      showToast("تم تغيير كلمة المرور بنجاح.");
    } catch (error) {
      if (["auth/invalid-credential", "auth/wrong-password"].includes(error?.code)) {
        setFieldError(passwordForm, "currentPassword", "كلمة المرور الحالية غير صحيحة.");
        currentInput.focus();
      } else {
        setStatus(status, translateError(error));
      }
    } finally {
      delete passwordForm.dataset.authBusy;
      setButtonBusy(button, false);
    }
  });

  async function removeAuthenticationAccount() {
    // Future Firestore cleanup goes here. Delete user-owned data before deleting the Authentication account.
    await deleteUser(currentUser);
    closeDelete(false, true);
    closeSettings(false, true);
    document.querySelectorAll("[data-login-modal].open").forEach((modal) => {
      modal.classList.remove("open");
      modal.setAttribute("aria-hidden", "true");
    });
    syncBodyLock();
    showToast("تم حذف الحساب بنجاح.");
  }

  deleteForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = deleteForm.querySelector("[data-confirm-delete-account]");
    if (!currentUser || deleteForm.dataset.authBusy === "true") {
      return;
    }

    const providers = getProviderState(currentUser);
    const passwordInput = deleteForm.querySelector('[data-account-input="deletePassword"]');
    const status = deleteModal.querySelector("[data-delete-account-status]");
    clearFormErrors(deleteForm);
    setStatus(status, "");

    if (providers.hasPassword && !passwordInput.value) {
      setFieldError(deleteForm, "deletePassword", "كلمة المرور الحالية مطلوبة.");
      passwordInput.focus();
      return;
    }

    deleteForm.dataset.authBusy = "true";
    setDeleteBusy(true);
    setButtonBusy(button, true, "جارٍ حذف الحساب...");
    try {
      if (providers.hasPassword) {
        const credential = EmailAuthProvider.credential(currentUser.email, passwordInput.value);
        await reauthenticateWithCredential(currentUser, credential);
      } else if (providers.hasGoogle) {
        await reauthenticateWithPopup(currentUser, googleProvider);
      } else {
        throw { code: "auth/operation-not-supported-in-this-environment" };
      }
      await removeAuthenticationAccount();
    } catch (error) {
      if (["auth/invalid-credential", "auth/wrong-password"].includes(error?.code)) {
        setFieldError(deleteForm, "deletePassword", "كلمة المرور الحالية غير صحيحة.");
        passwordInput.focus();
      } else if (error?.code === "auth/popup-closed-by-user") {
        setStatus(status, "تم إغلاق نافذة Google قبل تأكيد الهوية. لم يتم حذف الحساب.");
      } else {
        setStatus(status, translateError(error));
      }
    } finally {
      delete deleteForm.dataset.authBusy;
      setButtonBusy(button, false);
      setDeleteBusy(false);
    }
  });

  settingsModal.querySelector("[data-close-account-settings]").addEventListener("click", () => closeSettings(true));
  settingsModal.querySelector("[data-open-delete-account]").addEventListener("click", openDelete);
  deleteModal.querySelector("[data-close-delete-account]").addEventListener("click", () => closeSettings(true));
  deleteModal.querySelector("[data-back-from-delete]").addEventListener("click", () => closeDelete(true));
  deleteModal.querySelector("[data-cancel-delete-account]").addEventListener("click", () => closeDelete(true));
  logoutModal.querySelector("[data-cancel-logout]").addEventListener("click", () => closeLogoutConfirmation(true));
  logoutModal.querySelector("[data-confirm-logout]").addEventListener("click", (event) => void confirmLogout(event.currentTarget));
  logoutModal.addEventListener("click", (event) => {
    if (event.target === logoutModal) {
      closeLogoutConfirmation(true);
    }
  });

  document.addEventListener(
    "click",
    (event) => {
      const target = event.target instanceof Element ? event.target : null;
      const button = target?.closest("[data-open-login]");
      if (!button || !currentUser) {
        return;
      }
      event.preventDefault();
      event.stopImmediatePropagation();
      toggleMenu(ensureControl(button));
    },
    true
  );

  document.addEventListener("click", (event) => {
    if (openControl && !openControl.wrapper.contains(event.target)) {
      closeMenu(openControl, false);
    }
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "ArrowDown" && currentUser && document.activeElement?.matches("[data-account-trigger]")) {
      const loginButton = document.activeElement.closest(".account-control")?.querySelector("[data-open-login]");
      if (!loginButton) {
        return;
      }
      event.preventDefault();
      openMenu(ensureControl(loginButton), true);
      return;
    }
    if (event.key === "Escape") {
      if (logoutModal.classList.contains("open")) {
        event.preventDefault();
        closeLogoutConfirmation(true);
        return;
      }
      if (deleteModal.classList.contains("open")) {
        event.preventDefault();
        closeDelete(true);
        return;
      }
      if (settingsModal.classList.contains("open")) {
        event.preventDefault();
        closeSettings(true);
        return;
      }
      if (openControl) {
        event.preventDefault();
        closeMenu(openControl, true);
      }
      return;
    }
    if (event.key !== "Tab") {
      return;
    }

    const activeModal = logoutModal.classList.contains("open")
      ? logoutModal
      : deleteModal.classList.contains("open")
        ? deleteModal
        : settingsModal.classList.contains("open")
          ? settingsModal
          : null;
    if (!activeModal) {
      return;
    }
    const focusable = getFocusableElements(activeModal);
    if (!focusable.length) {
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

  window.addEventListener("resize", () => {
    if (openControl) {
      positionMenu(openControl);
    }
  });
  window.addEventListener("focus", () => {
    if (settingsModal.classList.contains("open")) {
      void refreshCurrentUser();
    }
  });

  return Object.freeze({
    setUser(user) {
      currentUser = user;
      if (!user) {
        closeMenu(openControl, false);
        if (logoutModal.classList.contains("open")) {
          closeLogoutConfirmation(false, true);
        }
        if (deleteModal.classList.contains("open")) {
          closeDelete(false, true);
        }
        if (settingsModal.classList.contains("open")) {
          closeSettings(false, true);
        }
      }
      syncUserInterface();
    },
    openSettings() {
      openAccountSettings(document.querySelector("[data-open-login]"));
    },
  });
}
