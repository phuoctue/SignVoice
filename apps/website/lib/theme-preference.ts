export const themeStorageKey = "signvoice-theme";

export const themeBootScript = `try {
  const theme = localStorage.getItem("${themeStorageKey}");
  if (theme === "light" || theme === "dark") document.documentElement.dataset.theme = theme;
} catch {}`;
