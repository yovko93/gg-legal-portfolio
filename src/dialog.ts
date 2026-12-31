export function byId<T extends Element = HTMLElement>(id: string): T {
  const element = document.querySelector<T>("#" + id);
  if (!element) throw new Error("Missing element #" + id);
  return element;
}

export function setupDialog(dialog: HTMLDialogElement, locked = () => false) {
  function dismiss() {
    if (!locked()) dialog.close();
  }
  dialog.querySelector("[data-close]")?.addEventListener("click", dismiss);
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dismiss();
  });
  dialog.addEventListener("cancel", (event) => {
    if (locked()) event.preventDefault();
  });

  return (opener: HTMLElement) => {
    // Restore focus to the actual opener even when a pointer click didn't focus it.
    opener.focus({ preventScroll: true });
    dialog.showModal();
    dialog.scrollTop = 0;
  };
}
