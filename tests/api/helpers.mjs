import { createClient } from "@supabase/supabase-js";
import { env } from "./env.mjs";

export const newClient = () =>
  createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });

export async function login(key) {
  const client = newClient();
  const { data, error } = await client.auth.signInWithPassword({ email: env[`TEST_${key}_EMAIL`], password: env[`TEST_${key}_PASSWORD`] });
  if (error) throw new Error(`${key} login failed: ${error.message}`);
  client.userId = data.user.id;
  return client;
}

// A tiny valid one-page PDF, for upload tests.
export const pdf = Buffer.from(
  "%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n" +
  "3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n",
);

export async function plotByNumber(client, number) {
  const { data, error } = await client.from("plot_map").select("*").eq("zone_code", "LW1").eq("number", number).single();
  if (error) throw error;
  return data;
}

export async function requestPlot(client, plot, { name = "Test Owner", registry = "TEST-1" } = {}) {
  const path = `${client.userId}/${crypto.randomUUID()}.pdf`;
  const upload = await client.storage.from("ownership-documents").upload(path, pdf, { contentType: "application/pdf" });
  if (upload.error) return { error: upload.error, path };
  const insert = await client.from("plot_requests").insert({ plot_id: plot.id, full_name: name, registry_number: registry, document_path: path });
  return { error: insert.error, path };
}
