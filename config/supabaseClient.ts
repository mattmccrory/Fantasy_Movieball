// config/supabaseClient.ts
// Shared Supabase client — works in both browser and server (Next.js)

import { createClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database'  // generated from Supabase CLI

const supabaseUrl  = process.env.NEXT_PUBLIC_SUPABASE_URL!
const supabaseAnon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!

if (!supabaseUrl || !supabaseAnon) {
  throw new Error(
    'Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY env vars'
  )
}

// Browser / client-side client (uses anon key + RLS)
export const supabase = createClient<Database>(supabaseUrl, supabaseAnon)

// ----------------------------------------------------------------
// Server-side admin client (bypasses RLS — only for API routes
// and scheduled jobs running in a secure server context)
// ----------------------------------------------------------------
export function createAdminClient() {
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!serviceKey) {
    throw new Error('Missing SUPABASE_SERVICE_ROLE_KEY env var')
  }
  return createClient<Database>(supabaseUrl, serviceKey, {
    auth: { persistSession: false },
  })
}