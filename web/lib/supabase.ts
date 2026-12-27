"use client";

import type { SupabaseClient } from "@supabase/supabase-js";

// Both values are public by design (the publishable key only works with row-level security).
const url = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "";
let client: Promise<SupabaseClient> | null = null;

export const supabaseEnabled = Boolean(url && key);

/** The sign-in library is about 60 KB, so it loads only when someone signs in or is already signed in. */
export async function loadSupabase(): Promise<SupabaseClient | null> {
  if (!supabaseEnabled || typeof window === "undefined") return null;
  client ??= import("@supabase/supabase-js").then(({ createClient }) => createClient(url, key, { auth: { persistSession: true, detectSessionInUrl: true } }));
  try {
    return await client;
  } catch (e) {
    client = null; // a failed download can be tried again
    throw e;
  }
}

/** True when this browser holds a Supabase session, or has just come back from a sign-in link. */
export function maybeSignedIn(): boolean {
  if (!supabaseEnabled || typeof window === "undefined") return false;
  if (client) return true;
  if (/[#&?](access_token|code|error_description)=/.test(window.location.hash + window.location.search)) return true;
  return Object.keys(localStorage).some((k) => /^sb-.+-auth-token/.test(k));
}
