import { createClient } from "@supabase/supabase-js";

export const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
);

// every request carries the login token
export async function api(url: string, init: RequestInit = {}) {
  const { data } = await supabase.auth.getSession();
  // the browser sets the content type itself for file uploads
  const json: Record<string, string> = init.body instanceof FormData ? {} : { "Content-Type": "application/json" };
  const res = await fetch(url, {
    ...init,
    headers: { ...json, Authorization: `Bearer ${data.session?.access_token}` },
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error);
  return body;
}
