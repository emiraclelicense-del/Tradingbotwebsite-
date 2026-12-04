import { createClient } from "@supabase/supabase-js";

const real = process.env.NEXT_PUBLIC_SUPABASE_URL!;
// in the browser go through this site (/sb, see next.config.ts) - some internet providers block *.supabase.co
const url = typeof window !== "undefined" ? `${window.location.origin}/sb` : real;
// keep the login under the same key as before (it is named after the Supabase project)
const storageKey = `sb-${new URL(real).hostname.split(".")[0]}-auth-token`;

export const supabase = createClient(url, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { auth: { storageKey } });
