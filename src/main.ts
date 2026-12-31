import { isService } from "../shared/inquiry";
import { services as catalog } from "../appsettings.json";
import { byId, setupDialog } from "./dialog";
import { openInquiry } from "./inquiry";
import { serviceIcons } from "./services";
import { initTheme } from "./theme";

function initNavigation() {
  const header = byId("head");
  const burger = byId("burger");
  const sections = Array.from(byId("nav").querySelectorAll("a"), (link) => ({
    link,
    section: byId(link.hash.slice(1)),
  }));

  function setMenu(open: boolean) {
    header.classList.toggle("open", open);
    burger.setAttribute("aria-expanded", String(open));
    burger.setAttribute("aria-label", open ? "Затворете менюто" : "Отворете менюто");
    if (open) sections[0]?.link.focus({ preventScroll: true });
  }

  burger.addEventListener("click", () => setMenu(!header.classList.contains("open")));
  document.addEventListener("click", (event) => {
    if (header.classList.contains("open") && event.target instanceof Node && !burger.contains(event.target)) {
      setMenu(false);
    }
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && header.classList.contains("open")) {
      setMenu(false);
      burger.focus();
    }
  });
  header.addEventListener("focusout", (event) => {
    if (event.relatedTarget instanceof Node && !header.contains(event.relatedTarget)) setMenu(false);
  });

  function updateSection() {
    header.classList.toggle("shadow", window.scrollY > 3);
    const threshold = header.offsetHeight + Math.min(window.innerHeight / 4, 160);
    const current =
      sections.findLast(({ section }) => section.getBoundingClientRect().top <= threshold) ?? sections[0];
    for (const entry of sections) {
      if (entry === current) entry.link.setAttribute("aria-current", "location");
      else entry.link.removeAttribute("aria-current");
    }
  }

  window.addEventListener("scroll", updateSection, { passive: true });
  window.addEventListener("resize", () => {
    if (burger.hidden || burger.offsetWidth === 0) setMenu(false);
    updateSection();
  });
  updateSection();

  // Keep the accordion exclusive even in browsers without details[name] grouping.
  const questions = document.querySelectorAll<HTMLDetailsElement>(".faqs details");
  for (const question of questions) {
    question.addEventListener("toggle", () => {
      if (!question.open) return;
      for (const other of questions) {
        if (other !== question) other.open = false;
      }
    });
  }
}

const detail = byId<HTMLDialogElement>("detail");
const openDetail = setupDialog(detail);

for (const button of document.querySelectorAll<HTMLButtonElement>("[data-ask]")) {
  button.addEventListener("click", () => openInquiry(button));
}

for (const button of document.querySelectorAll<HTMLButtonElement>("[data-service]")) {
  const id = button.dataset.service;
  if (!isService(id)) continue;
  button.addEventListener("click", () => {
    const example = catalog.items[id];
    byId<SVGUseElement>("detail-icon").setAttribute("href", "#" + serviceIcons[id]);
    byId("detail-title").textContent = example.name;
    byId("case").textContent = "„" + example.question + "“";
    byId("result").textContent = example.result;
    byId("needed").textContent = example.materials;
    byId("about-request").onclick = () => {
      detail.close();
      openInquiry(button, id);
    };
    openDetail(button);
  });
}

initTheme(byId<HTMLButtonElement>("theme-toggle"));
initNavigation();
