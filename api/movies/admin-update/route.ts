// app/api/movies/admin-update/route.ts  (Next.js App Router)
// POST /api/movies/admin-update
// Admin-only endpoint to update movie stats (box office, RT rating)
// or movie metadata. Every change is written to the audit_log. [1]

import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/config/supabaseClient'

// ---- Types ----
interface StatsPayload {
  type: 'stats'
  movieId: string
  adminId: string
  boxOfficeMillion?: number
  rtRating?: number
  asOfDate: string        // 'YYYY-MM-DD'
}

interface MetaPayload {
  type: 'meta'
  movieId: string
  adminId: string
  fields: Partial<{
    title: string
    releaseDate: string
    description: string
    trailerUrl: string
    status: 'upcoming' | 'released' | 'cancelled' | 'delayed'
  }>
}

interface OscarPayload {
  type: 'oscar'
  movieId: string
  adminId: string
  categoryId: string
  ceremonyYear: number
  action: 'add' | 'remove'
}

type AdminUpdatePayload = StatsPayload | MetaPayload | OscarPayload

export async function POST(req: NextRequest) {
  try {
    const body = await req.json() as AdminUpdatePayload
    const supabase = createAdminClient()

    // --- Auth: verify the caller is an admin ---
    const { data: adminUser, error: adminErr } = await supabase
      .from('users')
      .select('id, is_admin')
      .eq('id', body.adminId)
      .single()

    if (adminErr || !adminUser?.is_admin) {
      return NextResponse.json({ error: 'Unauthorized. Admin access required.' }, { status: 403 })
    }

    // --- Route to the correct handler ---
    switch (body.type) {
      case 'stats':   return await handleStatsUpdate(supabase, body)
      case 'meta':    return await handleMetaUpdate(supabase, body)
      case 'oscar':   return await handleOscarUpdate(supabase, body)
      default:
        return NextResponse.json({ error: 'Unknown update type.' }, { status: 400 })
    }
  } catch (err: any) {
    console.error('[admin-update]', err)
    return NextResponse.json({ error: 'Internal server error.' }, { status: 500 })
  }
}

// ----------------------------------------------------------------
// Stats update — inserts a new MOVIE_STATS snapshot row
// (never overwrites — keeps full history) [1]
// ----------------------------------------------------------------
async function handleStatsUpdate(supabase: ReturnType<typeof createAdminClient>, payload: StatsPayload) {
  const { movieId, adminId, boxOfficeMillion, rtRating, asOfDate } = payload

  if (boxOfficeMillion == null && rtRating == null) {
    return NextResponse.json({ error: 'Provide at least one of boxOfficeMillion or rtRating.' }, { status: 400 })
  }

  const { data: existing } = await supabase
    .from('movie_stats')
    .select('box_office_m, rt_rating')
    .eq('movie_id', movieId)
    .order('as_of_date', { ascending: false })
    .limit(1)
    .maybeSingle()

  // Insert new snapshot
  const { error: insertErr } = await supabase.from('movie_stats').insert({
    movie_id:      movieId,
    as_of_date:    asOfDate,
    box_office_m:  boxOfficeMillion ?? null,
    rt_rating:     rtRating ?? null,
    entered_by:    adminId,
  })

  if (insertErr) return NextResponse.json({ error: insertErr.message }, { status: 500 })

  // Audit log entries
  const auditEntries: any[] = []
  if (boxOfficeMillion != null) {
    auditEntries.push({
      admin_id:   adminId,
      table_name: 'movie_stats',
      record_id:  movieId,
      field_name: 'box_office_m',
      old_value:  existing?.box_office_m?.toString() ?? null,
      new_value:  boxOfficeMillion.toString(),
    })
  }
  if (rtRating != null) {
    auditEntries.push({
      admin_id:   adminId,
      table_name: 'movie_stats',
      record_id:  movieId,
      field_name: 'rt_rating',
      old_value:  existing?.rt_rating?.toString() ?? null,
      new_value:  rtRating.toString(),
    })
  }

  if (auditEntries.length) {
    await supabase.from('audit_log').insert(auditEntries)
  }

  return NextResponse.json({ success: true, action: 'stats_snapshot_added' })
}

// ----------------------------------------------------------------
// Metadata update — updates the movies row and logs each changed field
// ----------------------------------------------------------------
async function handleMetaUpdate(supabase: ReturnType<typeof createAdminClient>, payload: MetaPayload) {
  const { movieId, adminId, fields } = payload

  // Fetch current values for audit comparison
  const { data: current, error: fetchErr } = await supabase
    .from('movies')
    .select('title, release_date, description, trailer_url, status')
    .eq('id', movieId)
    .single()

  if (fetchErr || !current) return NextResponse.json({ error: 'Movie not found.' }, { status: 404 })

  const updatePayload: Record<string, any> = {}
  if (fields.title !== undefined)       updatePayload.title        = fields.title
  if (fields.releaseDate !== undefined) updatePayload.release_date = fields.releaseDate
  if (fields.description !== undefined) updatePayload.description  = fields.description
  if (fields.trailerUrl !== undefined)  updatePayload.trailer_url  = fields.trailerUrl
  if (fields.status !== undefined)      updatePayload.status       = fields.status

  if (Object.keys(updatePayload).length === 0) {
    return NextResponse.json({ error: 'No fields to update.' }, { status: 400 })
  }

  const { error: updateErr } = await supabase
    .from('movies')
    .update(updatePayload)
    .eq('id', movieId)

  if (updateErr) return NextResponse.json({ error: updateErr.message }, { status: 500 })

  // Audit each changed field
  const auditEntries = Object.entries(updatePayload).map(([field, newVal]) => ({
    admin_id:   adminId,
    table_name: 'movies',
    record_id:  movieId,
    field_name: field,
    old_value:  (current as any)[field]?.toString() ?? null,
    new_value:  newVal?.toString() ?? null,
  }))

  await supabase.from('audit_log').insert(auditEntries)

  return NextResponse.json({ success: true, action: 'movie_meta_updated', updated: updatePayload })
}

// ----------------------------------------------------------------
// Oscar update — adds or removes a win for a category
// ----------------------------------------------------------------
async function handleOscarUpdate(supabase: ReturnType<typeof createAdminClient>, payload: OscarPayload) {
  const { movieId, adminId, categoryId, ceremonyYear, action } = payload

  if (action === 'add') {
    const { error } = await supabase.from('movie_oscar_wins').upsert({
      movie_id:      movieId,
      category_id:   categoryId,
      ceremony_year: ceremonyYear,
    })
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })

    await supabase.from('audit_log').insert({
      admin_id:   adminId,
      table_name: 'movie_oscar_wins',
      record_id:  movieId,
      field_name: 'category_id',
      old_value:  null,
      new_value:  categoryId,
    })
  } else {
    const { error } = await supabase
      .from('movie_oscar_wins')
      .delete()
      .eq('movie_id', movieId)
      .eq('category_id', categoryId)
      .eq('ceremony_year', ceremonyYear)

    if (error) return NextResponse.json({ error: error.message }, { status: 500 })

    await supabase.from('audit_log').insert({
      admin_id:   adminId,
      table_name: 'movie_oscar_wins',
      record_id:  movieId,
      field_name: 'category_id',
      old_value:  categoryId,
      new_value:  null,
    })
  }

  return NextResponse.json({ success: true, action: `oscar_win_${action}ed` })
}