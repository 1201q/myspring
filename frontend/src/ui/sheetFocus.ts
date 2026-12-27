// BottomSheet is portalled to body. Leave sibling portals (e.g. select menus) usable.
export function manageSheetFocus(sheet: HTMLElement, modal: boolean) {
  const doc = sheet.ownerDocument;
  const trigger = doc.activeElement;
  const app = modal ? doc.getElementById("root") : null;
  const previousInert = app?.inert ?? false;
  const controls = () =>
    Array.from(sheet.querySelectorAll<HTMLElement>(
      "a[href], button, input, select, textarea, [tabindex], [contenteditable=true]",
    )).filter((el) =>
      el.tabIndex >= 0 && !el.matches(":disabled") && !el.closest("[inert]") &&
      el.getClientRects().length && getComputedStyle(el).visibility === "visible",
    );
  function cycle(event: KeyboardEvent) {
    if (event.key !== "Tab" || event.defaultPrevented) return;
    const list = controls();
    const first = list[0] ?? sheet;
    const last = list.at(-1) ?? sheet;
    if (doc.activeElement === sheet || doc.activeElement === (event.shiftKey ? first : last)) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus({ preventScroll: true });
    }
  }
  if (app) app.inert = true;
  if (modal) sheet.addEventListener("keydown", cycle);
  (controls()[0] ?? sheet).focus({ preventScroll: true });
  return () => {
    sheet.removeEventListener("keydown", cycle);
    if (app) app.inert = previousInert;
    if (modal && trigger instanceof HTMLElement && trigger.isConnected)
      trigger.focus({ preventScroll: true });
  };
}
