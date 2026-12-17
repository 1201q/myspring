const openPanels: HTMLElement[] = [];

export function stackMapPanel(panel: HTMLElement | null) {
  if (!panel) return;

  openPanels.push(panel);
  panel.style.setProperty("--map-panel-stack", String(openPanels.length));

  return () => {
    const index = openPanels.indexOf(panel);
    openPanels.splice(index, 1);
    panel.style.removeProperty("--map-panel-stack");
    for (let i = index; i < openPanels.length; i += 1) {
      openPanels[i].style.setProperty("--map-panel-stack", String(i + 1));
    }
  };
}
