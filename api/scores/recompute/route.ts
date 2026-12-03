// app/api/scores/recompute/route.ts  (Next.js App Router)
// POST /api/scores/recompute
// Triggers a full score recomputation for a season.
// Called manually by an admin or by the Vercel Cron job.

import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/config/supabaseClient'
import { scoreMovie, teamTotalPoints } from '@/lib/scoring'
import type { MovieScoreInput } from '@/lib/scoring'

export async function POST(req: NextRequest) {
  // Protect: check for cron secret or admin token
  const authHeader = req.headers.get('authorization')
  const cronSecret = process.env.CRON_SECRET
  if (cronSecret && authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 })
  }

  try {
    const { seasonId } = await req.json() as { seasonId: string }
    if (!seasonId) return NextResponse.json({ error: 'seasonId required.' }, { status: 400 })

    const supabase = createAdminClient()

    // 1. Load season
    const { data: season } = await supabase
      .from('seasons')
      .select('*')
      .eq('id', seasonId)
      .single()

    if (!season) return NextResponse.json({ error: 'Season not found.' }, { status: 404 })

    // 2. Load all teams in the season
    const { data: teams } = await supabase
      .from('teams')
      .select('id, team_name, user_id')
      .eq('season_id', seasonId)

    // 3. Load all movie scores from the view
    const { data: movieScores, error: viewErr } = await supabase
      .from('movie_scores')
      .select('*')

    if (viewErr) return NextResponse.json({ error: viewErr.message }, { status: 500 })

    const scoreMap = new Map(
      (movieScores ?? []).map((ms) => [ms.movie_id, ms])
    )

    // 4. Load all movies (for status/release_date)
    const { data: movies } = await supabase
      .from('movies')
      .select('id, title, status, release_date')

    const movieMap = new Map((movies ?? []).map((m) => [m.id, m]))

    // 5. For each team, get their active roster and sum up scores
    const standingsResults = []

    for (const team of teams ?? []) {
      const { data: slots } = await supabase
        .from('roster_slots')
        .select('movie_id')
        .eq('team_id', team.id)
        .is('dropped_at', null)

      const rosterMovieIds = (slots ?? []).map((s) => s.movie_id)

      const movieInputs: MovieScoreInput[] = rosterMovieIds.map((movieId) => {
        const stats  = scoreMap.get(movieId)
        const movie  = movieMap.get(movieId)
        return {
          movieId,
          title:            movie?.title ?? '',
          movieStatus:      (movie?.status ?? 'upcoming') as any,
          releaseDate:      movie?.release_date ?? null,
          boxOfficeMillion: stats?.bo ?? null,
          rtRating:         stats?.r  ?? null,
          oscarPoints:      season.include_oscars ? (stats?.oscar_points ?? 0) : 0,
          seasonEndDate:    season.end_date,
        }
      })

      const scoreResults = movieInputs.map((m) => scoreMovie(m))
      const totalPoints  = teamTotalPoints(scoreResults)

      standingsResults.push({
        teamId:    team.id,
        teamName:  team.team_name,
        totalPoints,
        movieScores: movieInputs.map((m, i) => ({
          movieId:    m.movieId,
          title:      m.title,
          points:     scoreResults[i].points,
          status:     scoreResults[i].status,
          reason:     scoreResults[i].reason,
        })),
      })
    }

    // Sort by total points descending
    standingsResults.sort((a, b) => b.totalPoints - a.totalPoints)

    return NextResponse.json({
      success:   true,
      seasonId,
      computedAt: new Date().toISOString(),
      standings: standingsResults,
    })
  } catch (err: any) {
    console.error('[scores/recompute]', err)
    return NextResponse.json({ error: 'Internal server error.' }, { status: 500 })
  }
}
