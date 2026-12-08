"use client";

import { useState } from "react";
import type { Dictionary, Locale } from "@/i18n/dictionaries";
import { fill, formatDate } from "@/lib/format";
import type { Overlay } from "@/lib/sentinel";
import type { Background } from "./mapSetup";

export type OverlayStatus =
  | { state: "idle" }
  | { state: "loading" }
  | { state: "error" }
  | { state: "ready"; from: string; to: string };

// The same colour ramps as the tiles: rdylgn for greenness, brbg for moisture.
const ramps: Record<Exclude<Overlay, "none">, string> = {
  ndvi: "linear-gradient(to right, #a50026, #f46d43, #fee08b, #a6d96a, #1a9850, #006837)",
  ndmi: "linear-gradient(to right, #8c510a, #d8b365, #f6e8c3, #c7eae5, #5ab4ac, #01665e)",
};

type Props = {
  lang: Locale;
  t: Dictionary["layers"];
  background: Background;
  onBackground: (value: Background) => void;
  overlay: Overlay;
  onOverlay: (value: Overlay) => void;
  status: OverlayStatus;
};

function Choice<T extends string>({ value, options, onChange }: { value: T; options: Array<[T, string]>; onChange: (value: T) => void }) {
  return (
    <div className="flex rounded-lg bg-stone-100 p-0.5">
      {options.map(([option, label]) => (
        <button
          key={option}
          type="button"
          aria-pressed={value === option}
          onClick={() => onChange(option)}
          className={`min-h-8 flex-1 rounded-md px-2 text-xs font-medium ${value === option ? "bg-white text-emerald-900 shadow-sm" : "text-stone-600 hover:text-stone-900"}`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

/** Map layers: which background, and which live Sentinel-2 reading on top. */
export function LayerControl({ lang, t, background, onBackground, overlay, onOverlay, status }: Props) {
  // null: open on wide screens, folded on phones, without reading the window during render.
  const [open, setOpen] = useState<boolean | null>(null);
  const pill = (
    <button
      type="button"
      onClick={() => setOpen(true)}
      className="rounded-full bg-white/95 px-3 py-1.5 text-xs font-semibold text-stone-800 shadow-md ring-1 ring-black/10"
    >
      {t.title}
    </button>
  );
  return (
    <div className="absolute left-2 top-2 z-10 max-w-[15rem]">
      {open !== true && <div className={open === null ? "sm:hidden" : ""}>{pill}</div>}
      {open !== false && (
        <div className={`${open === null ? "hidden sm:block" : ""} w-60 space-y-2.5 rounded-xl bg-white/95 p-3 text-xs text-stone-800 shadow-lg ring-1 ring-black/10`}>
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold">{t.title}</span>
            <button type="button" onClick={() => setOpen(false)} className="rounded px-1.5 py-0.5 text-stone-500 hover:bg-stone-100">
              {t.hide}
            </button>
          </div>
          <div className="space-y-1">
            <p className="text-stone-500">{t.background}</p>
            <Choice value={background} onChange={onBackground} options={[["closeup", t.closeup], ["sentinel", t.sentinel2025]]} />
            {background === "closeup" && <p className="text-stone-500">{t.closeupHint}</p>}
          </div>
          <div className="space-y-1">
            <p className="text-stone-500">{t.overlay}</p>
            <Choice value={overlay} onChange={onOverlay} options={[["none", t.none], ["ndvi", t.ndvi], ["ndmi", t.ndmi]]} />
          </div>
          {overlay !== "none" && (
            <div className="space-y-1">
              {/* The ramp runs left to right in both languages, so its labels do too. */}
              <div dir="ltr" className="h-2 rounded-full" style={{ backgroundImage: ramps[overlay] }} />
              <div dir="ltr" className="flex justify-between text-stone-600">
                <span>{overlay === "ndvi" ? t.sand : t.dry}</span>
                <span>{overlay === "ndvi" ? t.green : t.wet}</span>
              </div>
              <p className="text-stone-500" aria-live="polite">
                {status.state === "loading" && t.loading}
                {status.state === "error" && t.error}
                {status.state === "ready" && fill(t.dates, { from: formatDate(status.from, lang), to: formatDate(status.to, lang) })}
              </p>
              <p className="text-stone-500">{t.zoomHint}</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
