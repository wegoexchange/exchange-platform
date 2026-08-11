export type ThemeMode = "dark";

export const THEME_STORAGE_KEY = "wego-theme";

export function getInitialTheme(): ThemeMode {
  return "dark";
}

export function applyTheme(_theme: ThemeMode) {
  if (typeof document === "undefined") return;

  document.documentElement.classList.remove("aurora");
  document.documentElement.classList.add("dark");
  document.documentElement.style.colorScheme = "dark";
}

export function persistTheme(theme: ThemeMode) {
  applyTheme(theme);

  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // The visual theme still applies for the current session.
  }
}
