import type { Dictionary } from "@/i18n/dictionaries";

export function SiteFooter({ dict }: { dict: Dictionary }) {
  return (
    <footer className="border-t border-stone-200 bg-white">
      <div className="mx-auto flex max-w-6xl flex-wrap justify-between gap-2 px-4 py-6 text-sm text-stone-500">
        <span>{dict.home.eyebrow}</span>
        <span>{dict.footer.team}</span>
        <span>{dict.footer.imagery}</span>
      </div>
    </footer>
  );
}
