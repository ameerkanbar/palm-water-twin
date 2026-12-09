import { PalmIcon } from "@/components/PalmIcon";
import type { Dictionary } from "@/i18n/dictionaries";

export function SiteFooter({ dict }: { dict: Dictionary }) {
  const { footer } = dict;
  return (
    <footer className="bg-stone-900 text-stone-300">
      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 text-sm sm:grid-cols-[1.2fr_1.5fr_1fr]">
        <div>
          <p className="flex items-center gap-2 text-base font-semibold text-white">
            <PalmIcon className="h-6 w-6 text-emerald-400" />
            {dict.meta.title}
          </p>
          <p className="mt-3 text-stone-400">{footer.madeFor}</p>
        </div>
        <div>
          <p className="font-semibold text-white">{footer.sourcesTitle}</p>
          <ul className="mt-3 space-y-1.5 text-stone-400">
            <li>{footer.weather}</li>
            <li>{footer.satellite}</li>
            <li>{footer.imagery}</li>
            <li>{footer.photos}</li>
          </ul>
        </div>
        <div className="space-y-1.5 text-stone-400">
          <p className="font-semibold text-white">{footer.team}</p>
          <p>{dict.home.eyebrow}</p>
        </div>
      </div>
    </footer>
  );
}
