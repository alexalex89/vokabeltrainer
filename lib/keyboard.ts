/**
 * Bildschirmtastatur auf dem Handy. iOS Safari legt die Tastatur über das Layout und verkleinert nur den
 * Visual Viewport; `scrollIntoView` richtet sich aber nach dem Layout und hält verdeckte Elemente für sichtbar.
 * Android Chrome verkleinert dank `interactiveWidget: "resizes-content"` (app/layout.tsx) das Layout selbst,
 * dort sind Visual Viewport und Fenster gleich groß.
 */

export const REVEAL_MARGIN = 12;

/** Von der Tastatur verdeckte Höhe am unteren Fensterrand (0 ohne Tastatur bzw. ohne visualViewport). */
export function keyboardInset(win: Window = window): number {
  const vv = win.visualViewport;
  if (!vv) return 0;
  return Math.max(0, Math.round(win.innerHeight - vv.height - vv.offsetTop));
}

/**
 * Scrollt so wenig wie nötig, damit `el` im sichtbaren Bereich über der Tastatur liegt. Passt `el` nicht ganz
 * hinein, gewinnt die Unterkante (dort liegt der Weiter-Knopf).
 */
export function revealAboveKeyboard(el: HTMLElement, win: Window = window, margin = REVEAL_MARGIN): void {
  const vv = win.visualViewport;
  if (!vv) {
    el.scrollIntoView?.({ block: "nearest" });
    return;
  }
  const rect = el.getBoundingClientRect();
  const visibleTop = vv.offsetTop;
  const visibleBottom = vv.offsetTop + vv.height;
  let delta = 0;
  if (rect.height + 2 * margin > vv.height || rect.bottom + margin > visibleBottom) delta = rect.bottom + margin - visibleBottom;
  else if (rect.top - margin < visibleTop) delta = rect.top - margin - visibleTop;
  if (delta !== 0) win.scrollBy({ top: delta });
}

/**
 * Ruft `cb` auf, wenn der sichtbare Bereich innerhalb von `ms` kleiner wird (Tastatur oder Vorschlagsleiste
 * fährt noch aus). Vergrößern (Tastatur zu) und spätere Änderungen (Zoom, Fenstergröße) lösen nichts aus.
 * Gibt eine Aufräumfunktion zurück.
 */
export function onKeyboardGrow(cb: () => void, win: Window = window, ms = 1000): () => void {
  const vv = win.visualViewport;
  if (!vv) return () => {};
  let last = vv.height;
  const onResize = () => {
    if (vv.height < last) cb();
    last = vv.height;
  };
  vv.addEventListener("resize", onResize);
  const stop = () => {
    clearTimeout(timer);
    vv.removeEventListener("resize", onResize);
  };
  const timer = setTimeout(stop, ms);
  return stop;
}
