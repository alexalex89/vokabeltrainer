/**
 * Kurzer Ton bei richtiger Antwort (ALE-89, nur Design „Bunt“). Wird im Browser erzeugt, keine Audiodatei.
 * iOS-Safari gibt Audio nur innerhalb einer Nutzergeste frei: `unlockSound()` deshalb synchron im Klick/Enter
 * aufrufen, `playSuccessSound()` darf danach (nach dem Prüfen auf dem Server) folgen.
 */
let ctx: AudioContext | null = null;

export function unlockSound(): void {
  try {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    ctx ??= new Ctor();
    if (ctx.state === "suspended") void ctx.resume().catch(() => {});
  } catch {
    // kein Audio verfügbar – die App funktioniert ohne Ton
  }
}

export function playSuccessSound(): void {
  if (!ctx || ctx.state === "closed") return;
  // resume() aus unlockSound kann bei sehr schneller Antwort noch laufen
  if (ctx.state === "suspended") {
    void ctx.resume().then(beep, () => {});
    return;
  }
  beep();
}

function beep(): void {
  if (!ctx || ctx.state !== "running") return;
  try {
    const start = ctx.currentTime;
    // zwei kurze, aufsteigende Sinustöne mit weicher Hüllkurve
    [660, 990].forEach((freq, i) => {
      const t = start + i * 0.09;
      const osc = ctx!.createOscillator();
      const gain = ctx!.createGain();
      osc.type = "sine";
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.15, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
      osc.connect(gain).connect(ctx!.destination);
      osc.start(t);
      osc.stop(t + 0.13);
    });
  } catch {
    // Ton ist nur Zugabe
  }
}
