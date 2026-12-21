// The slot above the playback bar on phones holds one thing: the legend, a place card, or a
// business popup (design system: ScreenMobile). A card or popup holds the slot while it is open,
// and the legend steps back (InfoDock.module.css reads `html[data-slot-held]`).
let holders = 0;
const listeners = new Set<() => void>();

export function holdMobileSlot() {
  holders += 1;
  document.documentElement.dataset.slotHeld = "";
  for (const listener of listeners) listener();
  return () => {
    holders -= 1;
    if (holders <= 0) {
      holders = 0;
      delete document.documentElement.dataset.slotHeld;
    }
  };
}

export function onMobileSlotHeld(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
