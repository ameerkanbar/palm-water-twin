/**
 * The app's own alert sound: two water drops, then a two-note chime. It is
 * made in the browser with Web Audio, so there is no file to load and it
 * sounds the same on every device. Browsers only allow sound after the
 * person has tapped or pressed a key on the page, so a sound asked for
 * before that waits for their first tap.
 */

let context: AudioContext | null = null;
let waiting: Promise<void> | null = null;
let lastPlayed = 0;

function audio() {
  if (!context) context = new AudioContext();
  return context;
}

/** A drop of water: a short sine that slides up in pitch. */
function drop(ctx: AudioContext, out: AudioNode, at: number, from: number, to: number) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "sine";
  osc.frequency.setValueAtTime(from, at);
  osc.frequency.exponentialRampToValueAtTime(to, at + 0.09);
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(0.5, at + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.17);
  osc.connect(gain).connect(out);
  osc.start(at);
  osc.stop(at + 0.2);
}

/** A bell note: a triangle with a soft octave above it, fading slowly. */
function bell(ctx: AudioContext, out: AudioNode, at: number, frequency: number, length: number) {
  for (const [type, multiple, level] of [["triangle", 1, 0.32], ["sine", 2, 0.08]] as const) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(frequency * multiple, at);
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(level, at + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
    osc.connect(gain).connect(out);
    osc.start(at);
    osc.stop(at + length + 0.05);
  }
}

function play(ctx: AudioContext) {
  // Several alerts at once, or turning the sound on, ring once.
  if (performance.now() - lastPlayed < 2500) return;
  lastPlayed = performance.now();
  const out = ctx.createGain();
  out.gain.value = 0.8;
  out.connect(ctx.destination);
  const now = ctx.currentTime + 0.03;
  drop(ctx, out, now, 520, 1300);
  drop(ctx, out, now + 0.16, 700, 1750);
  bell(ctx, out, now + 0.4, 1318.5, 0.9); // E6
  bell(ctx, out, now + 0.58, 1975.5, 1.3); // B6
}

/** Plays the sound now if the browser allows it, or at the person's first tap. */
export function playAlertSound(): Promise<void> {
  if (typeof window === "undefined" || !("AudioContext" in window)) return Promise.resolve();
  const ctx = audio();
  if (ctx.state === "running") {
    play(ctx);
    return Promise.resolve();
  }
  if (waiting) return waiting;
  waiting = new Promise<void>((resolve) => {
    const events = ["pointerdown", "keydown"] as const;
    let started = false;
    const go = () => {
      if (started) return;
      started = true;
      for (const name of events) window.removeEventListener(name, go);
      ctx.resume().then(() => {
        play(ctx);
        waiting = null;
        resolve();
      });
    };
    // Some browsers allow it already, after an earlier tap on the site.
    ctx.resume().then(() => {
      if (ctx.state === "running") go();
    });
    for (const name of events) window.addEventListener(name, go);
  });
  return waiting;
}
