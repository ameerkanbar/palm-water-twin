/**
 * Photos of Liwa from Wikimedia Commons, shown with their author and licence.
 * The browser loads them from Wikimedia's own servers; nothing is copied into
 * this repository. Each one links back to its page on Commons.
 */

export type PhotoId = "oasis" | "moreeb" | "mezairaa" | "dates" | "sarab" | "road" | "sunset";

export type Photo = {
  /** Path of the file on Commons: the two hash folders and the file name. */
  path: string;
  author: string;
  licence: string;
  licenceUrl: string | null;
  /** Width over height of the original. */
  ratio: number;
};

const CC_BY_SA_4 = "https://creativecommons.org/licenses/by-sa/4.0/";

export const PHOTOS: Record<PhotoId, Photo> = {
  oasis: { path: "d/de/Liwa_Oasis_palm_trees_with_the_desert_view.jpg", author: "Josephyousry", licence: "CC BY-SA 4.0", licenceUrl: CC_BY_SA_4, ratio: 7360 / 4912 },
  moreeb: { path: "7/75/Moreeb_dunes.jpg", author: "Zamir", licence: "Public domain", licenceUrl: null, ratio: 2048 / 1360 },
  mezairaa: { path: "e/ef/Mezairaa_Fort.jpg", author: "Marko", licence: "CC BY-SA 4.0", licenceUrl: CC_BY_SA_4, ratio: 4864 / 3648 },
  dates: { path: "a/ad/Liwa_dates_festival_2017.jpg", author: "ShiluGeo1PU", licence: "CC BY-SA 4.0", licenceUrl: CC_BY_SA_4, ratio: 6016 / 4000 },
  sarab: { path: "0/0b/Qasr_al_sarab.jpg", author: "Darthjipsu", licence: "CC BY-SA 4.0", licenceUrl: CC_BY_SA_4, ratio: 5108 / 3406 },
  road: { path: "f/fb/Tilal_Liwa_Desert_Reclamation.jpg", author: "Clémence Jacqueri", licence: "CC BY-SA 4.0", licenceUrl: CC_BY_SA_4, ratio: 2419 / 1815 },
  sunset: { path: "4/43/Liwa_Sunsets.jpg", author: "Almzo7e", licence: "CC BY-SA 4.0", licenceUrl: CC_BY_SA_4, ratio: 4032 / 3024 },
};

const fileName = (photo: Photo) => photo.path.split("/").pop() as string;

/** A scaled copy from Wikimedia: 960, 1280 or 1920 pixels wide. */
export const photoUrl = (photo: Photo, width: 960 | 1280 | 1920) =>
  `https://upload.wikimedia.org/wikipedia/commons/thumb/${photo.path}/${width}px-${fileName(photo)}`;

/** The photo's page on Wikimedia Commons, with its full licence. */
export const photoPage = (photo: Photo) => `https://commons.wikimedia.org/wiki/File:${fileName(photo)}`;
