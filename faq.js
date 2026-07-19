const modal = document.querySelector("[data-login-modal]");
const openLoginButtons = document.querySelectorAll("[data-open-login]");
const closeLoginButton = document.querySelector("[data-close-login]");
const loginForm = document.querySelector("[data-login-form]");
const menuToggle = document.querySelector(".menu-toggle");
const mainNav = document.querySelector(".main-nav");
const faqItems = document.querySelectorAll(".faq-item");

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

faqItems.forEach((item, index) => {
  const question = item.querySelector(".faq-question");
  const answer = item.querySelector(".faq-answer");
  if (!question || !answer) {
    return;
  }

  const questionId = `faq-question-${index + 1}`;
  const answerId = `faq-answer-${index + 1}`;
  question.id = questionId;
  question.setAttribute("aria-controls", answerId);
  answer.id = answerId;
  answer.setAttribute("role", "region");
  answer.setAttribute("aria-labelledby", questionId);

  question.addEventListener("click", () => {
    const isOpen = item.classList.toggle("is-open");
    question.setAttribute("aria-expanded", String(isOpen));
    answer.setAttribute("aria-hidden", String(!isOpen));
  });
});

openLoginButtons.forEach((button) => button.addEventListener("click", openModal));
closeLoginButton?.addEventListener("click", closeModal);

loginForm?.addEventListener("submit", (event) => {
  event.preventDefault();
});

menuToggle?.addEventListener("click", () => {
  const isOpen = mainNav?.classList.toggle("open") || false;
  menuToggle.setAttribute("aria-expanded", String(isOpen));
});
