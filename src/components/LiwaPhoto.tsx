import { PHOTOS, photoUrl, type PhotoId } from "@/lib/liwaPhotos";

/**
 * A photo of Liwa filling its parent. The parent sets the size and needs
 * `relative` and `overflow-hidden`. Nothing is printed over the photo; its
 * author and licence show as the tooltip, which the CC BY-SA licence of
 * most of these photos asks for.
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
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={photoUrl(photo, width)}
      alt={alt}
      title={credit.replace("{author}", photo.author).replace("{licence}", photo.licence)}
      loading={priority ? "eager" : "lazy"}
      fetchPriority={priority ? "high" : "auto"}
      decoding="async"
      className={`absolute inset-0 h-full w-full object-cover ${className}`}
    />
  );
}
