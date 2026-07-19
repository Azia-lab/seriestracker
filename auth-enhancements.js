(() => {
  const signupFieldNames = ["username", "email", "birthdate", "password", "confirmPassword", "terms"];
  const signupControllers = new WeakMap();

  function getFormStatus(form) {
    return form?.querySelector("[data-login-status], [data-signup-status]") || null;
  }

  function setFormStatus(form, message, type = "error") {
    const status = getFormStatus(form);
    if (!status) {
      return;
    }

    status.textContent = message;
    status.classList.toggle("is-error", Boolean(message) && type === "error");
    status.classList.toggle("is-success", Boolean(message) && type === "success");
  }

  window.SeriesTrackerAuthUI = Object.freeze({
    validateSignup(form, options) {
      return signupControllers.get(form)?.validate(options) || { valid: false, values: {} };
    },
    setFormStatus,
    clearFormStatus(form) {
      setFormStatus(form, "", "error");
    },
  });

  function createSignupView() {
    const template = document.createElement("template");
    template.innerHTML = `
      <div class="auth-view signup-view" data-auth-view="signup" hidden>
        <h2 id="signup-title">إنشاء حساب</h2>
        <p class="login-intro">أنشئ حسابك للبدء في متابعة مسلسلاتك وحفظ تقدمك.</p>
        <form class="login-form signup-form" data-signup-form novalidate>
          <label class="field-label" data-signup-field="username">
            <span>اسم المستخدم</span>
            <span class="input-shell">
              <img class="input-icon" src="logo/user.png" alt="" />
              <input type="text" name="username" autocomplete="username" minlength="4" maxlength="32" required spellcheck="false" data-signup-input="username" aria-describedby="signup-username-error" />
            </span>
            <small class="field-error" id="signup-username-error" data-signup-error="username" aria-live="polite"></small>
          </label>

          <label class="field-label" data-signup-field="email">
            <span>البريد الإلكتروني</span>
            <span class="input-shell">
              <img class="input-icon" src="logo/email.png" alt="" />
              <input type="email" name="email" autocomplete="email" required data-signup-input="email" aria-describedby="signup-email-error" />
            </span>
            <small class="field-error" id="signup-email-error" data-signup-error="email" aria-live="polite"></small>
          </label>

          <label class="field-label" data-signup-field="birthdate">
            <span>تاريخ الميلاد</span>
            <span class="input-shell date-shell">
              <input type="date" name="birthdate" autocomplete="bday" required data-signup-input="birthdate" aria-describedby="signup-birthdate-error" />
            </span>
            <small class="field-error" id="signup-birthdate-error" data-signup-error="birthdate" aria-live="polite"></small>
          </label>

          <label class="field-label" data-signup-field="password">
            <span>كلمة المرور</span>
            <span class="input-shell password-shell">
              <img class="input-icon" src="logo/password.png" alt="" />
              <input type="password" name="password" autocomplete="new-password" minlength="8" required data-password-input data-signup-input="password" aria-describedby="signup-password-error" />
              <button class="toggle-password" type="button" data-toggle-password aria-label="إظهار كلمة المرور" aria-pressed="false">
                <img src="logo/view.png" alt="" data-password-icon />
              </button>
            </span>
            <small class="field-error" id="signup-password-error" data-signup-error="password" aria-live="polite"></small>
          </label>

          <label class="field-label" data-signup-field="confirmPassword">
            <span>تأكيد كلمة المرور</span>
            <span class="input-shell password-shell">
              <img class="input-icon" src="logo/password.png" alt="" />
              <input type="password" name="confirmPassword" autocomplete="new-password" minlength="8" required data-password-input data-signup-input="confirmPassword" aria-describedby="signup-confirm-password-error" />
              <button class="toggle-password" type="button" data-toggle-password aria-label="إظهار كلمة المرور" aria-pressed="false">
                <img src="logo/view.png" alt="" data-password-icon />
              </button>
            </span>
            <small class="field-error" id="signup-confirm-password-error" data-signup-error="confirmPassword" aria-live="polite"></small>
          </label>

          <div class="terms-field" data-signup-field="terms">
            <label class="terms-consent">
              <input type="checkbox" name="terms" required data-signup-input="terms" aria-describedby="signup-terms-error" />
              <span>أوافق على <a href="legal.html" target="_blank" rel="noopener noreferrer">شروط الاستخدام</a> و<a href="legal.html" target="_blank" rel="noopener noreferrer">سياسة الخصوصية</a></span>
            </label>
            <small class="field-error" id="signup-terms-error" data-signup-error="terms" aria-live="polite"></small>
          </div>

          <button class="primary-btn full-width signup-submit" type="submit" disabled aria-disabled="true">إنشاء حساب</button>
          <p class="signup-status" data-signup-status role="status" aria-live="polite"></p>
          <p class="signup-prompt">لديك حساب بالفعل؟ <a href="#login" data-auth-target="login">تسجيل الدخول</a></p>
        </form>
      </div>
    `;
    return template.content.firstElementChild;
  }

  function ensureLoginView(dialog) {
    let loginView = dialog.querySelector('[data-auth-view="login"]');

    if (!loginView) {
      const title = dialog.querySelector("#login-title");
      const form = dialog.querySelector("form.login-form");
      if (!title || !form) {
        return null;
      }

      const nodes = [];
      let node = title;
      while (node) {
        const nextNode = node.nextSibling;
        nodes.push(node);
        if (node === form) {
          break;
        }
        node = nextNode;
      }

      loginView = document.createElement("div");
      loginView.className = "auth-view";
      loginView.dataset.authView = "login";
      dialog.insertBefore(loginView, title);
      nodes.forEach((currentNode) => loginView.appendChild(currentNode));
    }

    const loginForm = loginView.querySelector("form.login-form");
    if (loginForm) {
      loginForm.dataset.loginForm = "";
      const loginEmail = loginForm.querySelector('input[type="email"]');
      if (loginEmail) {
        loginEmail.dataset.loginEmail = "";
      }

      const loginPassword = loginForm.querySelector('input[autocomplete="current-password"]');
      if (loginPassword) {
        loginPassword.dataset.loginPassword = "";
      }

      const rememberInput = loginForm.querySelector(".remember-me input");
      if (rememberInput) {
        rememberInput.dataset.loginRemember = "";
      }

      const resetPasswordLink = loginForm.querySelector(".form-row > a");
      if (resetPasswordLink) {
        resetPasswordLink.dataset.resetPassword = "";
      }

      const loginSubmit = loginForm.querySelector('button[type="submit"]');
      if (loginSubmit) {
        loginSubmit.dataset.loginSubmit = "";
      }

      let loginStatus = loginForm.querySelector("[data-login-status]");
      if (!loginStatus && loginSubmit) {
        loginStatus = document.createElement("p");
        loginStatus.className = "auth-form-status";
        loginStatus.dataset.loginStatus = "";
        loginStatus.setAttribute("role", "status");
        loginStatus.setAttribute("aria-live", "polite");
        loginSubmit.insertAdjacentElement("beforebegin", loginStatus);
      }

      const signupLink = loginForm.querySelector(".signup-prompt a");
      if (signupLink) {
        signupLink.href = "#signup";
        signupLink.dataset.authTarget = "signup";
      }
    }

    const googleButton = loginView.querySelector(".google-btn");
    if (googleButton) {
      googleButton.dataset.googleLogin = "";
    }

    return loginView;
  }

  function bindPasswordToggles(modal) {
    modal.querySelectorAll("[data-toggle-password]").forEach((toggle) => {
      if (toggle.dataset.passwordToggleReady === "true") {
        return;
      }

      const shell = toggle.closest(".password-shell");
      const input = shell?.querySelector("[data-password-input]");
      const icon = toggle.querySelector("[data-password-icon]");
      if (!input || !icon) {
        return;
      }

      toggle.dataset.passwordToggleReady = "true";
      toggle.addEventListener("click", () => {
        const shouldShowPassword = input.type === "password";
        input.type = shouldShowPassword ? "text" : "password";
        toggle.setAttribute("aria-pressed", String(shouldShowPassword));
        toggle.setAttribute("aria-label", shouldShowPassword ? "إخفاء كلمة المرور" : "إظهار كلمة المرور");
        icon.src = shouldShowPassword ? "logo/hide.png" : "logo/view.png";
      });
    });
  }

  function getAge(birthdateValue) {
    const [year, month, day] = birthdateValue.split("-").map(Number);
    const birthdate = new Date(year, month - 1, day);

    if (
      !year ||
      !month ||
      !day ||
      birthdate.getFullYear() !== year ||
      birthdate.getMonth() !== month - 1 ||
      birthdate.getDate() !== day
    ) {
      return null;
    }

    const today = new Date();
    let age = today.getFullYear() - year;
    const birthdayPassed = today.getMonth() > month - 1 || (today.getMonth() === month - 1 && today.getDate() >= day);

    if (!birthdayPassed) {
      age -= 1;
    }

    return age;
  }

  function keepEnglishLettersAndNumbers(fieldName, input) {
    if (!["username", "password", "confirmPassword"].includes(fieldName)) {
      return;
    }

    const originalValue = input.value;
    const originalCaret = input.selectionStart ?? originalValue.length;
    const cleanValue = (value) => {
      return fieldName === "username"
        ? value.replace(/[^A-Za-z0-9_-]/g, "")
        : value.replace(/[^A-Za-z0-9]/g, "");
    };
    const filteredValue = cleanValue(originalValue);

    if (filteredValue === originalValue) {
      return;
    }

    const filteredBeforeCaret = cleanValue(originalValue.slice(0, originalCaret));
    input.value = filteredValue;
    input.setSelectionRange?.(filteredBeforeCaret.length, filteredBeforeCaret.length);
  }

  function setupAuthModal(modal) {
    const dialog = modal.querySelector(".login-modal");
    const loginView = dialog && ensureLoginView(dialog);
    if (!dialog || !loginView) {
      return;
    }

    let signupView = dialog.querySelector('[data-auth-view="signup"]');
    if (!signupView) {
      signupView = createSignupView();
      loginView.insertAdjacentElement("afterend", signupView);
    }

    const authViews = dialog.querySelectorAll("[data-auth-view]");
    const signupForm = dialog.querySelector("[data-signup-form]");
    const signupSubmit = dialog.querySelector(".signup-submit");
    const signupInputs = Object.fromEntries(
      Array.from(dialog.querySelectorAll("[data-signup-input]")).map((input) => [input.dataset.signupInput, input])
    );

    function showAuthView(viewName, moveFocus = true) {
      authViews.forEach((view) => {
        view.hidden = view.dataset.authView !== viewName;
      });

      const isSignup = viewName === "signup";
      dialog.classList.toggle("is-signup", isSignup);
      dialog.setAttribute("aria-labelledby", isSignup ? "signup-title" : "login-title");

      if (moveFocus) {
        const focusTarget = isSignup ? signupInputs.username : dialog.querySelector("[data-login-email]");
        window.setTimeout(() => focusTarget?.focus(), 0);
      }
    }

    function setSignupError(fieldName, message) {
      const field = signupForm?.querySelector(`[data-signup-field="${fieldName}"]`);
      const error = signupForm?.querySelector(`[data-signup-error="${fieldName}"]`);
      const input = signupInputs[fieldName];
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

    function getSignupError(fieldName) {
      const input = signupInputs[fieldName];
      if (!input) {
        return "";
      }

      if (fieldName === "terms") {
        return input.checked ? "" : "يجب الموافقة على شروط الاستخدام وسياسة الخصوصية.";
      }

      const value = fieldName === "email" ? input.value.trim() : input.value;
      if (!value.trim()) {
        const requiredMessages = {
          username: "اسم المستخدم مطلوب.",
          email: "البريد الإلكتروني مطلوب.",
          birthdate: "تاريخ الميلاد مطلوب.",
          password: "كلمة المرور مطلوبة.",
          confirmPassword: "تأكيد كلمة المرور مطلوب.",
        };
        return requiredMessages[fieldName];
      }

      if (fieldName === "username") {
        if (!/^[A-Za-z][A-Za-z0-9_-]*$/.test(value)) {
          return "يسمح فقط بالحروف الإنجليزية.";
        }
        if (Array.from(value).length < 4) {
          return "يجب ألا يقل اسم المستخدم عن 4 أحرف.";
        }
      }

      if (fieldName === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
        return "أدخل بريدًا إلكترونيًا بصيغة صحيحة.";
      }

      if (fieldName === "birthdate") {
        const age = getAge(value);
        if (age === null) {
          return "أدخل تاريخ ميلاد صحيحًا.";
        }
        if (age < 18) {
          return "يجب أن يكون العمر 18 عامًا أو أكثر.";
        }
      }

      if (fieldName === "password" && value.length < 8) {
        return "يجب ألا تقل كلمة المرور عن 8 أحرف.";
      }

      if (fieldName === "confirmPassword" && value !== signupInputs.password?.value) {
        return "كلمتا المرور غير متطابقتين.";
      }

      return "";
    }

    function validateSignupField(fieldName) {
      const message = getSignupError(fieldName);
      setSignupError(fieldName, message);
      return !message;
    }

    function clearSignupStatus() {
      setFormStatus(signupForm, "", "error");
    }

    function validateSignupForm({ focusInvalid = true } = {}) {
      ["username", "password", "confirmPassword"].forEach((fieldName) => {
        const input = signupInputs[fieldName];
        if (input) {
          keepEnglishLettersAndNumbers(fieldName, input);
        }
      });

      const valid = signupFieldNames.map(validateSignupField).every(Boolean);
      if (!valid && focusInvalid) {
        signupForm?.querySelector('[aria-invalid="true"]')?.focus();
      }

      return {
        valid,
        values: {
          username: signupInputs.username?.value.trim() || "",
          email: signupInputs.email?.value.trim() || "",
          birthdate: signupInputs.birthdate?.value || "",
          password: signupInputs.password?.value || "",
          confirmPassword: signupInputs.confirmPassword?.value || "",
          termsAccepted: Boolean(signupInputs.terms?.checked),
        },
      };
    }

    function syncSignupSubmit() {
      const approved = Boolean(signupInputs.terms?.checked);
      if (signupSubmit) {
        signupSubmit.disabled = !approved;
        signupSubmit.setAttribute("aria-disabled", String(!approved));
      }
    }

    function setMaximumBirthdate() {
      const birthdateInput = signupInputs.birthdate;
      if (!birthdateInput) {
        return;
      }

      const latestBirthdate = new Date();
      latestBirthdate.setFullYear(latestBirthdate.getFullYear() - 18);
      const year = latestBirthdate.getFullYear();
      const month = String(latestBirthdate.getMonth() + 1).padStart(2, "0");
      const day = String(latestBirthdate.getDate()).padStart(2, "0");
      birthdateInput.max = `${year}-${month}-${day}`;
    }

    dialog.querySelectorAll("[data-auth-target]").forEach((link) => {
      link.addEventListener("click", (event) => {
        event.preventDefault();
        showAuthView(link.dataset.authTarget);
      });
    });

    document.querySelectorAll("[data-open-login]").forEach((button) => {
      button.addEventListener("click", () => showAuthView("login", false));
    });

    Object.entries(signupInputs).forEach(([fieldName, input]) => {
      if (fieldName === "terms") {
        input.addEventListener("change", () => {
          clearSignupStatus();
          syncSignupSubmit();
          validateSignupField("terms");
        });
        return;
      }

      input.addEventListener("blur", () => validateSignupField(fieldName));
      input.addEventListener("input", () => {
        keepEnglishLettersAndNumbers(fieldName, input);
        clearSignupStatus();
        const field = signupForm?.querySelector(`[data-signup-field="${fieldName}"]`);
        if (field?.classList.contains("has-error")) {
          validateSignupField(fieldName);
        }

        if (fieldName === "password" && signupInputs.confirmPassword?.value) {
          validateSignupField("confirmPassword");
        }
      });
    });

    signupControllers.set(signupForm, {
      validate: validateSignupForm,
    });

    signupForm?.addEventListener("submit", (event) => {
      event.preventDefault();
      clearSignupStatus();
      validateSignupForm();
    });

    bindPasswordToggles(modal);
    setMaximumBirthdate();
    syncSignupSubmit();
    showAuthView("login", false);
  }

  document.querySelectorAll("[data-login-modal]").forEach(setupAuthModal);
})();
