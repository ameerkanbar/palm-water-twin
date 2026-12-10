import type { Dictionary } from "@/i18n/dictionaries";

type Problem = { message?: string; code?: string; status?: number } | null | undefined;

/** Turn a Supabase or network error into a sentence the user can act on. */
export function explain(error: Problem | unknown, dict: Dictionary): string {
  const e = (error ?? {}) as { message?: string; code?: string; status?: number; name?: string };
  const message = (e.message ?? "").toLowerCase();
  const code = e.code ?? "";
  const t = dict.errors;

  if (e.name === "TypeError" && message.includes("fetch")) return t.network;
  if (message.includes("failed to fetch") || message.includes("network")) return t.network;
  if (code === "invalid_credentials" || message.includes("invalid login credentials")) return t.invalidLogin;
  if (code === "weak_password" || message.includes("password should be")) return t.weakPassword;
  if (code === "user_already_exists" || message.includes("already registered")) return t.userExists;
  if (code === "email_address_not_authorized" || message.includes("not authorized")) return t.emailNotAllowed;
  if (code === "over_email_send_rate_limit" || code === "over_request_rate_limit" || e.status === 429) return t.rateLimit;
  if (message.includes("5 requests waiting")) return t.tooManyPending;
  if (code === "23505" && message.includes("water_logs")) return t.doneTwice;
  if (code === "23505" && message.includes("zones")) return t.badZone;
  if (code === "23505" || message.includes("plot_requests_one_live_per_plot")) return t.plotNotAvailable;
  if (message.includes("row-level security") && message.includes("plot_requests")) return t.plotNotAvailable;
  if (message.includes("overlaps a plot already on the map")) return t.landOverlap;
  if (message.includes("3 land requests waiting")) return t.tooManyLand;
  if (message.includes("upload the ownership document")) return t.uploadFirst;
  if (message.includes("choose the zone")) return t.chooseZone;
  if (message.includes("overlap")) return t.overlap;
  if (message.includes("stay fixed")) return t.numbersFixed;
  if (message.includes("has requests")) return t.plotHasRequests;
  if (message.includes("sign up first")) return t.workerUnknown;
  if (message.includes("give a reason")) return t.reasonNeeded;
  if (message.includes("at least one super admin")) return t.keepSuperAdmin;
  if (message.includes("daily job account")) return t.jobAccount;
  if (message.includes("create an account first")) return t.accountFirst;
  if (message.includes("zones_code") || message.includes("zones_name") || (message.includes("check constraint") && message.includes("zones"))) return t.badZone;
  if (message.includes("crosses itself") || message.includes("geojson") || message.includes("single polygon") ||
      message.includes("in the uae") || message.includes("square metres") || message.includes("hectares")) return t.badShape;
  if (code === "42501" || message.includes("permission denied") || /only (the|an?) /.test(message)) return t.notAllowed;
  return t.generic;
}
