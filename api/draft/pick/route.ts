// app/api/draft/pick/route.ts  (Next.js App Router)
// POST /api/draft/pick
// Submits a draft pick for the authenticated team.

import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/config/supabaseClient'
import {
  computeSnakeOrder,
  validatePick,
  getDraftPool,
} from '@/lib/draftLogic'

export async function POST(req: NextRequest) {
  try {
    const body = await req.json()
    const { draftId, teamId, movieId } = body as {
      draftId: string
      teamId:  string
      movieId: string
    }

    if (!draftId || !teamId || !movieId) {
      return NextResponse.json({ error: 'draftId, teamId, and movieId are required.' }, { status: 400 })
    }

    const supabase = createAdminClient()

    // 1. Load draft
    const { data: draft, error: draftErr } = await supabase
      .from('drafts')
      .select('*')
      .eq('id', draftId)
      .single()

    if (draftErr || !draft) {
      return NextResponse.json({ error: 'Draft not found.' }, { status: 404 })
    }
    if (draft.status !== 'active') {
      return NextResponse.json({ error: `Draft is not active (status: ${draft.status}).` }, { status: 400 })
    }

    // 2. Load draft order
    const { data: orderRows, error: orderErr } = await supabase
      .from('draft_order')
      .select('team_id, position')
      .eq('draft_id', draftId)
      .order('position', { ascending: true })

    if (orderErr || !orderRows?.length) {
      return NextResponse.json({ error: 'Draft order not set.' }, { status: 500 })
    }

    // 3. Compute snake order
    const snakeOrder = computeSnakeOrder(
      orderRows.map((r) => ({ teamId: r.team_id, position: r.position })),
      draft.rounds
    )

    // 4. Count picks already made
    const { count: picksAlreadyMade } = await supabase
      .from('draft_picks')
      .select('id', { count: 'exact', head: true })
      .eq('draft_id', draftId)

    const pickCount = picksAlreadyMade ?? 0
    const currentTurn = snakeOrder[pickCount]

    if (!currentTurn) {
      return NextResponse.json({ error: 'All rounds complete.' }, { status: 400 })
    }

    // 5. Validate the pick
    const validationError = await validatePick(supabase, {
      draftId,
      teamId,
      movieId,
      expectedPickNumber: currentTurn.pickNumber,
      snakeOrder,
      picksAlreadyMade:   pickCount,
    })

    if (validationError) {
      return NextResponse.json({ error: validationError }, { status: 400 })
    }

    // 6. Insert the pick
    const { data: pick, error: insertErr } = await supabase
      .from('draft_picks')
      .insert({
        draft_id:     draftId,
        team_id:      teamId,
        movie_id:     movieId,
        round_number: currentTurn.round,
        pick_number:  currentTurn.pickNumber,
      })
      .select()
      .single()

    if (insertErr) {
      return NextResponse.json({ error: insertErr.message }, { status: 500 })
    }

    // 7. Add to roster_slots
    await supabase.from('roster_slots').insert({
      team_id:       teamId,
      movie_id:      movieId,
      draft_pick_id: pick.id,
      source:        'draft',
    })

    // 8. Check if draft is now complete
    const totalPicks = snakeOrder.length
    if (pickCount + 1 >= totalPicks) {
      await supabase
        .from('drafts')
        .update({ status: 'completed' })
        .eq('id', draftId)
    }

    return NextResponse.json({
      success: true,
      pick,
      nextTurn: snakeOrder[pickCount + 1] ?? null,
    })
  } catch (err: any) {
    console.error('[draft/pick]', err)
    return NextResponse.json({ error: 'Internal server error.' }, { status: 500 })
  }
}