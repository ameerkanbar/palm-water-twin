import { PHOTOS, photoPage, photoUrl, type PhotoId } from "@/lib/liwaPhotos";

/**
 * A photo of Liwa from Wikimedia Commons, filling its parent, with the
 * author and licence in a corner. The parent sets the size and needs
 * `relative` and `overflow-hidden`.
 */
export function LiwaPhoto({
  id,
  alt,
  credit,
  width = 1280,
  priority = false,
  className = "",
}: {
  id: PhotoId;
  alt: string;
  /** "Photo: {author} · {licence}" from the dictionary. */
  credit: string;
  width?: 960 | 1280 | 1920;
  priority?: boolean;
  className?: string;
}) {
  const photo = PHOTOS[id];
  const text = credit.replace("{author}", photo.author).replace("{licence}", photo.licence);
  return (
    <>
      {/* Served straight from Wikimedia, as its licence and page ask. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={photoUrl(photo, width)}
        alt={alt}
        loading={priority ? "eager" : "lazy"}
        fetchPriority={priority ? "high" : "auto"}
        decoding="async"
        className={`absolute inset-0 h-full w-full object-cover ${className}`}
      />
      <a
        href={photoPage(photo)}
        target="_blank"
        rel="noreferrer"
        className="absolute top-2 end-2 z-10 rounded bg-black/55 px-2 py-0.5 text-[11px] text-white/90 hover:bg-black/75 hover:text-white"
      >
        {text}
      </a>
    </>
  );
}
