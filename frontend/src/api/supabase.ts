import { createClient } from "@supabase/supabase-js";

export const supabaseUrl = import.meta.env.VITE_SUPABASE_URL?.replace(/\/+$/, "");
const publicKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

let client: ReturnType<typeof createClient> | undefined;

export function supabaseAuth(): ReturnType<typeof createClient>["auth"] {
  if (!supabaseUrl || !publicKey) throw new Error("Missing Supabase browser configuration.");
  client ??= createClient(supabaseUrl, publicKey);

  return client.auth;
}

export async function accessToken() {
  const { data, error } = await supabaseAuth().getSession();
  if (error) throw error;

  return data.session?.access_token ?? null;
}
