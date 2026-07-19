(function () {
  "use strict";

  const modal = document.querySelector("[data-login-modal]");
  const openLoginButtons = document.querySelectorAll("[data-open-login]");
  const closeLoginButton = document.querySelector("[data-close-login]");
  const loginForm = document.querySelector(".login-form");
  const menuToggle = document.querySelector(".menu-toggle");
  const mainNav = document.querySelector(".main-nav");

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

  openLoginButtons.forEach((button) => button.addEventListener("click", openModal));
  closeLoginButton?.addEventListener("click", closeModal);
  loginForm?.addEventListener("submit", (event) => event.preventDefault());
  menuToggle?.addEventListener("click", () => {
    const isOpen = mainNav?.classList.toggle("open") || false;
    menuToggle.setAttribute("aria-expanded", String(isOpen));
  });
})();
