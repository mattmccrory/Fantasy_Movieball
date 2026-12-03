// app/api/draft/autopick/route.ts
// POST /api/draft/autopick
// Triggers an auto-pick for a team when their timer expires.

import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/config/supabaseClient'
import { computeSnakeOrder, getDraftPool, getAutoPick } from '@/lib/draftLogic'

export async function POST(req: NextRequest) {
  try {
    const { draftId, teamId, queue = [] } = await req.json() as {
      draftId: string
      teamId:  string
      queue:   string[]
    }

    const supabase = createAdminClient()

    const { data: draft } = await supabase
      .from('drafts')
      .select('*')
      .eq('id', draftId)
      .single()

    if (!draft || draft.status !== 'active') {
      return NextResponse.json({ error: 'Draft not active.' }, { status: 400 })
    }

    const pool = await getDraftPool(supabase, draft, draft.season_id)
    const movie = await getAutoPick(pool, queue)

    if (!movie) {
      return NextResponse.json({ error: 'No movies available in pool.' }, { status: 400 })
    }

    // Delegate to the main pick handler
    const pickRes = await fetch(`${process.env.NEXT_PUBLIC_APP_URL}/api/draft/pick`, {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify({ draftId, teamId, movieId: movie.id }),
    })

    const result = await pickRes.json()
    return NextResponse.json(result, { status: pickRes.status })
  } catch (err: any) {
    console.error('[draft/autopick]', err)
    return NextResponse.json({ error: 'Internal server error.' }, { status: 500 })
  }
}