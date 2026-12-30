import { initTheme } from "./theme";
import { isService, serviceIcons, serviceIds, type ServiceId } from "./services";
import { profile, services as catalog } from "../appsettings.json";

const services = catalog.items;

function byId<T extends Element = HTMLElement>(id: string): T {
  const element = document.querySelector<T>("#" + id);
  if (!element) throw new Error("Missing element #" + id);
  return element;
}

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

function showDialog(dialog: HTMLDialogElement, opener: HTMLElement) {
  // Native dialogs restore focus on close. Some browsers don't focus clicked buttons.
  opener.focus({ preventScroll: true });
  dialog.showModal();
  dialog.scrollTop = 0;
}

const detail = byId<HTMLDialogElement>("detail");
const draft = byId<HTMLDialogElement>("draft");
const form = byId<HTMLFormElement>("request");
const choice = byId<HTMLSelectElement>("choice");
const message = byId<HTMLTextAreaElement>("message");
const deadline = byId<HTMLInputElement>("deadline");
const error = byId("form-error");
const review = byId("review");
const output = byId<HTMLTextAreaElement>("prepared");
const note = byId("copied");
const defaultTip = message.placeholder;
for (const id of serviceIds) {
  choice.add(new Option(services[id].name, id));
}

for (const dialog of [detail, draft]) {
  dialog.querySelector("[data-close]")?.addEventListener("click", () => dialog.close());
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close();
  });
}

function clearError() {
  error.hidden = true;
  error.textContent = "";
  const field = form.querySelector("[aria-invalid]");
  field?.removeAttribute("aria-invalid");
  field?.removeAttribute("aria-describedby");
}

function showError(field: HTMLElement, text: string) {
  field.closest("label")?.after(error);
  error.hidden = false;
  error.textContent = text;
  field.setAttribute("aria-invalid", "true");
  field.setAttribute("aria-describedby", error.id);
  field.focus();
}

form.addEventListener("input", (event) => {
  if (event.target instanceof Element && event.target.hasAttribute("aria-invalid")) clearError();
});

// Only the selected service's draft is visible. No inquiry data leaves this page.
type Selection = ServiceId | "";
const drafts = new Map<Selection, { text: string; date: string }>();
let selected: Selection = "";

function selectService(service: Selection) {
  clearError();
  if (selected !== service) {
    // Keep an unassigned message when its author picks a service for the first time.
    if (selected || drafts.has(service)) {
      drafts.set(selected, { text: message.value, date: deadline.value });
      const saved = drafts.get(service);
      message.value = saved?.text ?? "";
      deadline.value = saved?.date ?? "";
    } else {
      drafts.delete("");
    }
    selected = service;
  }
  choice.value = selected;
  message.placeholder = selected ? services[selected].tip : defaultTip;
}

choice.addEventListener("change", () => selectService(isService(choice.value) ? choice.value : ""));

function switchView(preview: boolean) {
  form.hidden = preview;
  review.hidden = !preview;
  note.textContent = "";
  draft.scrollTop = 0;
}

function todayInSofia() {
  return new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Sofia" });
}

function openDraft(opener: HTMLElement, service = selected) {
  selectService(service);
  deadline.min = todayInSofia();
  switchView(false);
  showDialog(draft, opener);
}

for (const button of document.querySelectorAll<HTMLButtonElement>("[data-ask]")) {
  button.addEventListener("click", () => openDraft(button));
}

for (const button of document.querySelectorAll<HTMLButtonElement>("[data-service]")) {
  const id = button.dataset.service;
  if (!isService(id)) continue;
  button.addEventListener("click", () => {
    const example = services[id];
    byId<SVGUseElement>("detail-icon").setAttribute("href", "#" + serviceIcons[id]);
    byId("detail-title").textContent = example.name;
    byId("case").textContent = "„" + example.question + "“";
    byId("result").textContent = example.result;
    byId("needed").textContent = example.materials;
    byId("about-request").onclick = () => {
      detail.close();
      openDraft(button, id);
    };
    showDialog(detail, button);
  });
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  clearError();
  deadline.min = todayInSofia();
  if (!isService(choice.value)) return showError(choice, "Изберете услуга.");
  if (!message.value.trim()) return showError(message, "Опишете накратко задачата.");
  if (message.value.length > message.maxLength) {
    return showError(message, "Съкратете описанието до " + message.maxLength + " знака.");
  }
  if (!deadline.validity.valid) {
    return showError(deadline, "Изберете днешна или бъдеща дата.");
  }

  const when = deadline.value
    ? "Желан срок за подготовка — " + deadline.value.split("-").reverse().join(".") + " г."
    : "";
  output.value = [
    "Здравейте, " + profile.name + ",",
    "Интересувам се от услугата „" + services[choice.value].description + "“.",
    message.value.trim(),
    when,
    "Моля да уточним цената и възможния срок за изпълнение.",
  ]
    .filter(Boolean)
    .join("\n\n");
  switchView(true);
  output.focus({ preventScroll: true });
});

byId("edit").addEventListener("click", () => {
  switchView(false);
  message.focus();
});

byId("copy-btn").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(output.value);
    note.textContent = "Запитването е копирано.";
  } catch {
    output.focus();
    output.select();
    note.textContent = "Маркирах текста. Изберете „Копиране“ от менюто на устройството.";
  }
});

initTheme(byId<HTMLButtonElement>("theme-toggle"));
initNavigation();
