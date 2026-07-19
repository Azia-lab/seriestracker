(() => {
  const AUTH_UI_HINT_KEY = "seriesTrackerAuthUiHint";

  try {
    const hint = JSON.parse(localStorage.getItem(AUTH_UI_HINT_KEY) || "null");
    const initial = typeof hint?.initial === "string" ? hint.initial.toUpperCase() : "";
    if (!/^[A-Z]$/.test(initial)) {
      return;
    }

    document.documentElement.classList.add("auth-state-hinted");
    document.documentElement.style.setProperty("--auth-initial", `"${initial}"`);
  } catch {
    localStorage.removeItem(AUTH_UI_HINT_KEY);
  }
})();
