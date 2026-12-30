// Expose the local health check only during development.
async function checkWorker(output: HTMLOutputElement) {
  output.hidden = false;
  output.textContent = "Проверка на локалната услуга…";
  try {
    const response = await fetch("/api/health", { signal: AbortSignal.timeout(5000) });
    const data: unknown = await response.json();
    if (response.ok && data && typeof data === "object" && "status" in data && data.status === "ok") {
      output.textContent = "Локалната услуга работи. Изпращането на имейли е изключено.";
      return;
    }
  } catch {
    // Use the same safe message for a timeout or an unexpected response.
  }
  output.textContent = "Неуспешна връзка с локалната услуга.";
}

if (import.meta.env.DEV) {
  const output = document.querySelector<HTMLOutputElement>("#local-status");
  if (output) void checkWorker(output);
}
