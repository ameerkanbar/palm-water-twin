"use client";

import { useState, useSyncExternalStore } from "react";
import { getDictionary, locales, type Dictionary, type Locale } from "@/i18n/dictionaries";
import { fill, formatDate, formatNumber } from "@/lib/format";
import { plotLitres } from "./PlotLitres";

const STORE_KEY = "worker-message-language";
const noSubscribe = () => () => {};

/**
 * Today's amount as a ready WhatsApp message for the worker, in the
 * language they read. The owner picks the worker in WhatsApp and sends it.
 */
export function WorkerMessage({
  number,
  perPalm,
  palms,
  day,
  lang,
  dict,
}: {
  number: number;
  perPalm: number;
  palms: number | null;
  day: string;
  lang: Locale;
  dict: Dictionary;
}) {
  // The language last chosen on this device, else the page's.
  const saved = useSyncExternalStore(
    noSubscribe,
    () => window.localStorage.getItem(STORE_KEY),
    () => null,
  );
  const [chosen, setChosen] = useState<Locale | null>(null);
  const messageLang: Locale = chosen ?? (locales.find((item) => item === saved) as Locale | undefined) ?? lang;

  const text = () => {
    const words = getDictionary(messageLang).today;
    const values = {
      number: formatNumber(number, messageLang),
      date: formatDate(day, messageLang),
      perPalm: formatNumber(perPalm, messageLang),
      litres: palms ? formatNumber(plotLitres(perPalm, palms), messageLang) : "",
      link: `${window.location.origin}/${messageLang}/today`,
    };
    return fill(palms ? words.message : words.messageNoPalms, values);
  };

  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <a
        href="https://wa.me/"
        onClick={(event) => {
          event.currentTarget.href = `https://wa.me/?text=${encodeURIComponent(text())}`;
        }}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-2 rounded-lg bg-[#1f8f4e] px-3 py-2 font-medium text-white hover:bg-[#18733f]"
      >
        <svg viewBox="0 0 24 24" className="size-4" fill="currentColor" aria-hidden>
          <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.3-.4.7-1.4.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.8 11.9 11.9 0 0 0 4.6 4c1.7.7 2.3.8 3.2.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.1-1.2l-.5-.3Z" />
        </svg>
        {dict.today.sendWorker}
      </a>
      <label className="flex items-center gap-1 text-stone-600">
        <span>{dict.today.messageIn}</span>
        <select
          value={messageLang}
          onChange={(event) => {
            const value = event.target.value as Locale;
            setChosen(value);
            window.localStorage.setItem(STORE_KEY, value);
          }}
          className="rounded-md border border-stone-300 bg-white px-2 py-1"
        >
          {locales.map((item) => (
            <option key={item} value={item} lang={item}>
              {getDictionary(item).nav.languageName}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}
