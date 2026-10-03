import { createClient } from "@supabase/supabase-js"

// Set in Vercel → Project → Settings → Environment Variables (and in a local
// .env for development; see .env.example). Without them the app still runs and
// keeps everything in the local upload queue.
const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_ANON_KEY

export const supabase = url && key
  ? createClient(url, key, { auth: { persistSession: true, storageKey: "biopod-lab-auth" } })
  : null

export const SITE = "Cambridge, MA"
