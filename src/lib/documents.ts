// Ownership documents: the private store's file rules, shared by plot and land requests.
import { DOCUMENT_TYPES, DOCUMENTS_BUCKET, supabase } from "./supabase";

const EXTENSIONS: Record<string, string> = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/heic": "heic",
  "image/heif": "heif",
};

/** Some phones send HEIC photos without a type, so fall back to the name. */
export function documentType(file: File) {
  if (DOCUMENT_TYPES.includes(file.type)) return file.type;
  const ext = file.name.split(".").pop()?.toLowerCase();
  const byExt: Record<string, string> = { pdf: "application/pdf", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", heic: "image/heic", heif: "image/heif" };
  return ext ? byExt[ext] ?? null : null;
}

/** Uploads into the owner's own folder and returns the stored path. */
export async function uploadDocument(userId: string, file: File, type: string) {
  if (!supabase) throw new Error("Supabase is not configured");
  const path = `${userId}/${crypto.randomUUID()}.${EXTENSIONS[type]}`;
  const upload = await supabase.storage.from(DOCUMENTS_BUCKET).upload(path, file, { contentType: type, upsert: false });
  if (upload.error) throw upload.error;
  return path;
}

/** Removes a document whose request was not saved. */
export async function removeDocument(path: string) {
  await supabase?.storage.from(DOCUMENTS_BUCKET).remove([path]);
}

/** Opens a private document in a new tab for two minutes. Returns an error, if any. */
export async function openDocument(path: string): Promise<unknown> {
  if (!supabase) return null;
  // Open the tab first, so phone browsers do not block it as a pop-up.
  const tab = window.open("", "_blank");
  const { data, error } = await supabase.storage.from(DOCUMENTS_BUCKET).createSignedUrl(path, 120);
  if (error || !data) {
    tab?.close();
    return error;
  }
  if (tab) {
    tab.opener = null;
    tab.location.replace(data.signedUrl);
  } else {
    window.location.assign(data.signedUrl);
  }
  return null;
}
