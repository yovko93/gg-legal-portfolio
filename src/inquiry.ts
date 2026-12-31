import { profile, services } from "../appsettings.json";
import {
  isLoopback,
  isService,
  messageLimit,
  previewPrefix,
  serviceIds,
  todayInSofia,
  validateInquiry,
  type Inquiry,
  type InquiryFields,
  type ServiceId,
} from "../shared/inquiry";
import { byId, setupDialog } from "./dialog";
import {
  prepareSubmission,
  retryExpired,
  sendInquiry,
  type Attempt,
  type SubmissionResult,
} from "./submission";
import { requestToken } from "./turnstile";

const dialog = byId<HTMLDialogElement>("draft");
const form = byId<HTMLFormElement>("request");
const fields = {
  service: byId<HTMLSelectElement>("choice"),
  email: byId<HTMLInputElement>("email"),
  name: byId<HTMLInputElement>("name"),
  message: byId<HTMLTextAreaElement>("message"),
  deadline: byId<HTMLInputElement>("deadline"),
};
const { service: choice, message, deadline } = fields;
const defaultTip = message.placeholder;
const error = byId("form-error");
const review = byId("review");
const output = byId<HTMLTextAreaElement>("prepared");
const note = byId("copied");
const simulation = byId("simulation-result");
const send = byId<HTMLButtonElement>("send");
const sendLabel = send.querySelector("span")!;
const edit = byId<HTMLButtonElement>("edit");
const copy = byId<HTMLButtonElement>("copy-btn");
const close = dialog.querySelector<HTMLButtonElement>("[data-close]")!;
const failure = byId("send-error");
const success = byId("success");
const status = byId("send-status");
const verification = byId("verification");
const challenge = byId("challenge");
const cancelChallenge = byId("cancel-challenge");

type Selection = ServiceId | "";
const drafts = new Map<Selection, InquiryFields>();
const attempts = new Map<ServiceId, Attempt>();
let selected: Selection = "";
let preview: Inquiry | undefined;
let sending = false;
let challengeController: AbortController | undefined;
let retryAt = 0;
let retryTimer: number | undefined;
const showDialog = setupDialog(dialog, () => sending);

function localPreview() {
  return (
    challenge.dataset.localPreview === "true" &&
    challenge.dataset.sitekey === "" &&
    isLoopback(location.hostname)
  );
}

for (const id of serviceIds) {
  choice.add(new Option(services.items[id].name, id));
}

function readFields(): InquiryFields {
  return {
    service: selected,
    email: fields.email.value,
    name: fields.name.value,
    message: message.value,
    deadline: deadline.value,
  };
}

function updateCount() {
  const count = message.value.trim().length;
  const label = byId("char-count");
  label.textContent = count + " / " + messageLimit;
  label.classList.toggle("over-limit", count > messageLimit);
}

function clearError() {
  const field = form.querySelector("[aria-invalid]");
  field?.removeAttribute("aria-invalid");
  if (field === message) message.setAttribute("aria-describedby", "privacy-hint");
  else field?.removeAttribute("aria-describedby");
  error.hidden = true;
  error.textContent = "";
}

function showError(key: keyof InquiryFields, text: string) {
  const field = fields[key];
  field.closest("label")!.after(error);
  error.hidden = false;
  error.textContent = text;
  field.setAttribute("aria-invalid", "true");
  field.setAttribute("aria-describedby", field === message ? "form-error privacy-hint" : "form-error");
  field.focus();
}

form.addEventListener("input", (event) => {
  if (event.target === message) updateCount();
  if (event.target instanceof Element && event.target.hasAttribute("aria-invalid")) clearError();
});

function selectService(next: Selection, assignDraft = false) {
  clearError();
  if (next !== selected) {
    // Only an explicit selection inside the form can assign a draft to an empty service.
    if (selected || !assignDraft || drafts.has(next)) {
      const current = readFields();
      if (current.email || current.name || current.message || current.deadline) drafts.set(selected, current);
      const saved = drafts.get(next);
      fields.email.value = saved?.email ?? "";
      fields.name.value = saved?.name ?? "";
      message.value = saved?.message ?? "";
      deadline.value = saved?.deadline ?? "";
    }
    drafts.delete(next);
    selected = next;
  }
  choice.value = selected;
  message.placeholder = selected ? services.items[selected].tip : defaultTip;
  updateCount();
}

choice.addEventListener("change", () => {
  if (!form.hidden && !sending) selectService(isService(choice.value) ? choice.value : "", true);
});

function display(view: "edit" | "review" | "success") {
  form.hidden = view !== "edit";
  review.hidden = view !== "review";
  success.hidden = view !== "success";
  const notice = document.getElementById("test-notice");
  if (notice) notice.hidden = view === "success";
  simulation.hidden = true;
  simulation.textContent = "";
  byId("step").textContent =
    view === "edit" ? "Стъпка 1 от 2" : view === "review" ? "Стъпка 2 от 2" : "Готово";
  byId("draft-title").textContent = view === "review" ? "Преглед на запитването" : "Вашето запитване";
  failure.hidden = true;
  note.textContent = "";
  status.textContent = "";
  dialog.scrollTop = 0;
  if (view !== "review") {
    window.clearTimeout(retryTimer);
    preview = undefined;
    output.value = "";
  }
}

export function openInquiry(opener: HTMLElement, service = selected) {
  if (sending) return;
  selectService(service);
  deadline.min = todayInSofia();
  display("edit");
  showDialog(opener);
  (service ? fields.email : choice).focus({ preventScroll: true });
}

function formatReview(data: Inquiry) {
  const item = services.items[data.service];
  return [
    "Здравейте, " + profile.name + ",",
    "Услуга — " + item.name + "\n" + item.description,
    data.message,
    data.deadline && "Желан срок — " + data.deadline.split("-").reverse().join(".") + " г.",
    data.name + "\nИмейл за отговор — " + data.email,
  ]
    .filter(Boolean)
    .join("\n\n");
}

function updateSend() {
  window.clearTimeout(retryTimer);
  const remaining = Math.ceil((retryAt - Date.now()) / 1000);
  send.disabled = sending || remaining > 0;
  if (sending) sendLabel.textContent = "Изпращане…";
  else if (remaining > 0) {
    sendLabel.textContent = "Опитайте след " + remaining + " сек.";
    retryTimer = window.setTimeout(updateSend, 1000);
  } else sendLabel.textContent = failure.hidden ? "Изпрати запитването" : "Опитайте отново";
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  if (form.hidden || sending) return;
  clearError();
  deadline.min = todayInSofia();
  const result = validateInquiry(readFields(), deadline.min);
  if (!result.ok) return showError(result.field, result.error);
  if (deadline.validity.badInput) return showError("deadline", "Въведете валидна дата.");
  preview = result.value;
  output.value = formatReview(preview);
  display("review");
  send.hidden = review.dataset.directOnly === "true";
  if (send.hidden) {
    failure.hidden = false;
    byId("failure-message").setAttribute("role", "status");
    byId("failure-message").textContent =
      "Изпращането през сайта е изключено. Копирайте текста и се свържете с мен директно.";
  } else {
    if (reviewExpired(preview)) return;
    updateSend();
  }
  output.scrollTop = 0;
  output.focus({ preventScroll: true });
});

edit.addEventListener("click", () => {
  if (sending) return;
  display("edit");
  message.focus();
});

copy.addEventListener("click", async () => {
  const current = preview;
  if (!current || sending) return;
  try {
    await navigator.clipboard.writeText(output.value);
    if (preview === current && !sending) note.textContent = "Запитването е копирано.";
  } catch {
    if (preview !== current || sending || !dialog.open) return;
    output.focus();
    output.select();
    note.textContent = "Маркирах текста. Изберете „Копиране“ от менюто на устройството.";
  }
});

function setStage(stage: "idle" | "verifying" | "sending") {
  sending = stage !== "idle";
  if (sending) review.focus({ preventScroll: true });
  edit.disabled = copy.disabled = close.disabled = sending;
  verification.hidden = stage !== "verifying";
  send.hidden = stage === "verifying";
  if (stage === "verifying") verification.scrollIntoView({ block: "nearest" });
  review.setAttribute("aria-busy", String(stage === "sending"));
  status.textContent = stage === "verifying" ? "Проверка за сигурност…" : sending ? "Изпращане…" : "";
  updateSend();
}

cancelChallenge.addEventListener("click", () => challengeController?.abort());

function showFailure(message: string, retry = 0) {
  retryAt = retry;
  failure.hidden = false;
  byId("failure-message").textContent = message;
  setStage("idle");
  failure.focus();
}

function reviewExpired(data: Inquiry) {
  if (retryExpired(data, attempts.get(data.service))) {
    showFailure(
      "Запитването може вече да е получено. Преди да изпратите ново, свържете се с мен за потвърждение.",
      retryAt,
    );
    send.hidden = true;
    return true;
  }
  deadline.min = todayInSofia();
  if (!data.deadline || data.deadline >= deadline.min) return false;
  setStage("idle");
  display("edit");
  showError("deadline", "Изберете днешна или бъдеща дата.");
  return true;
}

async function verifyAttempt() {
  const siteKey = challenge.dataset.sitekey;
  if (!siteKey) return showFailure("Изпращането все още не е достъпно. Можете да копирате текста.");

  const controller = new AbortController();
  challengeController = controller;
  setStage("verifying");
  try {
    const token = await requestToken(challenge, siteKey, controller.signal);
    controller.signal.throwIfAborted();
    return token;
  } catch {
    if (!controller.signal.aborted) {
      return showFailure("Проверката не беше успешна. Опитайте отново.");
    }
    setStage("idle");
    send.focus();
    return;
  } finally {
    challengeController = undefined;
  }
}

send.addEventListener("click", async () => {
  if (!dialog.open || !preview || send.hidden || sending || Date.now() < retryAt) return;
  const data = preview;
  if (reviewExpired(data)) return;
  failure.hidden = true;
  note.textContent = "";
  const token = localPreview() ? previewPrefix + crypto.randomUUID() : await verifyAttempt();
  if (!token) return;

  // A deadline or retry window can expire during the interactive check.
  if (reviewExpired(data)) return;
  setStage("sending");
  let result: SubmissionResult;
  try {
    const attempt = prepareSubmission(data, attempts.get(data.service));
    attempts.set(data.service, attempt);
    const startedAt = Date.now();
    result = await sendInquiry(attempt.submission, token);
    if ("uncertain" in result && result.uncertain && !localPreview()) attempt.uncertainSince ??= startedAt;
  } catch {
    result = { accepted: false, message: "Не успяхме да подготвим изпращането. Опитайте отново." };
  }
  if ("simulated" in result) {
    setStage("idle");
    attempts.delete(data.service);
    send.hidden = true;
    simulation.hidden = false;
    simulation.textContent = "Тест № " + result.reference + " е успешен. Имейл не е изпратен.";
    simulation.focus();
    return;
  }
  if (!result.accepted) return showFailure(result.message, result.retryAt);

  setStage("idle");
  attempts.delete(data.service);
  form.reset();
  selectService("");
  display("success");
  byId("reference").textContent = result.reference;
  success.focus();
});

byId("done").addEventListener("click", () => dialog.close());
dialog.addEventListener("close", () => {
  if (dialog.open) return;
  window.clearTimeout(retryTimer);
  preview = undefined;
  output.value = "";
  byId("reference").textContent = "";
});
