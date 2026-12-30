export function initTheme(toggle: HTMLButtonElement) {
  const root = document.documentElement;
  const color = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');

  function apply(dark: boolean) {
    root.dataset.theme = dark ? "dark" : "light";
    toggle.setAttribute("aria-pressed", String(dark));
    toggle.title = dark ? "Включете светлата тема" : "Включете тъмната тема";
    if (color) color.content = dark ? "#0e2227" : "#f6fbf9";
  }

  apply(root.dataset.theme === "dark");
  toggle.hidden = false;
  toggle.addEventListener("click", () => {
    const dark = root.dataset.theme !== "dark";
    apply(dark);
    try {
      localStorage.setItem("gg-theme", dark ? "dark" : "light");
    } catch {
      // The control still works for the current page when storage is disabled.
    }
  });
}
