import { createBrowserClient } from "@supabase/ssr";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

/**
 * Browser-safe Supabase client, or null until the project is connected.
 * Only the publishable key belongs here. Row Level Security in
 * supabase/migrations decides what it can read and write.
 *
 * In the browser the session lives in cookies (path /, SameSite=Lax, kept
 * for 400 days and refreshed while the site is open), so an account stays
 * signed in across visits until it logs out. On the server, where pages are
 * pre-rendered for everyone, the client keeps no session at all.
 */
export const supabase: SupabaseClient | null =
  url && publishableKey
    ? typeof window === "undefined"
      ? createClient(url, publishableKey, { auth: { persistSession: false, autoRefreshToken: false } })
      : createBrowserClient(url, publishableKey)
    : null;

/** Where supabase-js kept the session before it moved to cookies. */
export const LEGACY_SESSION_KEY = /^sb-[a-z0-9]+-auth-token$/;

export const DOCUMENTS_BUCKET = "ownership-documents";
export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;
export const DOCUMENT_TYPES = [
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/heic",
  "image/heif",
];
