// lib/draftLogic.ts
// Snake draft engine for Fantasy Movieball.
// Handles: order computation, pick validation, auto-pick, pool filtering.

import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database'

type DB = Database['public']
type Draft      = DB['Tables']['drafts']['Row']
type DraftOrder = DB['Tables']['draft_order']['Row']
type DraftPick  = DB['Tables']['draft_picks']['Row']
type Movie      = DB['Tables']['movies']['Row']

// ----------------------------------------------------------------
// Snake order computation
// Given the base position list [A, B, C, D], snake produces:
//   Round 1: A B C D  (positions ascending)
//   Round 2: D C B A  (positions descending)
//   Round 3: A B C D  ...etc
// ----------------------------------------------------------------
export function computeSnakeOrder(
  basePositions: { teamId: string; position: number }[],
  totalRounds: number
): { round: number; pickNumber: number; teamId: string }[] {
  const sorted = [...basePositions].sort((a, b) => a.position - b.position)
  const picks: { round: number; pickNumber: number; teamId: string }[] = []
  let globalPick = 1

  for (let round = 1; round <= totalRounds; round++) {
    const isOddRound = round % 2 === 1
    const order      = isOddRound ? sorted : [...sorted].reverse()

    for (const slot of order) {
      picks.push({ round, pickNumber: globalPick, teamId: slot.teamId })
      globalPick++
    }
  }

  return picks
}

// ----------------------------------------------------------------
// Determine whose turn it is right now
// ----------------------------------------------------------------
export function currentPick(
  snakeOrder: { round: number; pickNumber: number; teamId: string }[],
  picksAlreadyMade: number
): { round: number; pickNumber: number; teamId: string } | null {
  return snakeOrder[picksAlreadyMade] ?? null
}

// ----------------------------------------------------------------
// Build the available movie pool for a draft
// Pool = movies with release_date inside the draft window
//        that have NOT already been picked in any draft in this season
// ----------------------------------------------------------------
export async function getDraftPool(
  supabase: SupabaseClient<Database>,
  draft: Draft,
  seasonId: string
): Promise<Movie[]> {
  // Get all movie IDs already picked in this season
  const { data: existingPicks, error: pickError } = await supabase
    .from('draft_picks')
    .select('movie_id, drafts!inner(season_id)')
    .eq('drafts.season_id', seasonId)

  if (pickError) throw new Error(pickError.message)

  const pickedIds = new Set((existingPicks ?? []).map((p) => p.movie_id))

  // Fetch movies in the window
  const { data: movies, error: movieError } = await supabase
    .from('movies')
    .select('*')
    .gte('release_date', draft.window_start)
    .lte('release_date', draft.window_end)
    .in('status', ['upcoming', 'released'])   // exclude cancelled/delayed
    .order('release_date', { ascending: true })

  if (movieError) throw new Error(movieError.message)

  // Filter out already-picked movies
  return (movies ?? []).filter((m) => !pickedIds.has(m.id))
}

// ----------------------------------------------------------------
// Validate a pick before writing it
// Returns null if valid, or an error string if invalid
// ----------------------------------------------------------------
export async function validatePick(
  supabase: SupabaseClient<Database>,
  params: {
    draftId: string
    teamId: string
    movieId: string
    expectedPickNumber: number
    snakeOrder: { round: number; pickNumber: number; teamId: string }[]
    picksAlreadyMade: number
  }
): Promise<string | null> {
  const { draftId, teamId, movieId, expectedPickNumber, snakeOrder, picksAlreadyMade } = params

  // 1. Is it this team's turn?
  const turn = currentPick(snakeOrder, picksAlreadyMade)
  if (!turn) return 'All picks have already been made.'
  if (turn.teamId !== teamId) return `It is not your pick. Current turn belongs to team ${turn.teamId}.`
  if (turn.pickNumber !== expectedPickNumber) return 'Pick number mismatch — please refresh.'

  // 2. Is the movie already taken?
  const { data: existing } = await supabase
    .from('draft_picks')
    .select('id')
    .eq('draft_id', draftId)
    .eq('movie_id', movieId)
    .maybeSingle()

  if (existing) return 'That movie has already been drafted.'

  // 3. Is the movie still in the pool (not cancelled/delayed and within window)?
  const { data: draft } = await supabase
    .from('drafts')
    .select('window_start, window_end, season_id')
    .eq('id', draftId)
    .single()

  if (!draft) return 'Draft not found.'

  const { data: movie } = await supabase
    .from('movies')
    .select('release_date, status')
    .eq('id', movieId)
    .single()

  if (!movie) return 'Movie not found.'
  if (movie.status === 'cancelled') return 'That movie has been cancelled.'
  if (!movie.release_date) return 'Movie has no release date set.'
  if (movie.release_date < draft.window_start || movie.release_date > draft.window_end) {
    return 'Movie release date is outside this draft window.'
  }

  return null  // Valid!
}

// ----------------------------------------------------------------
// Auto-pick logic
// Picks the first available movie from the team's queued preferences,
// falling back to the first available movie in the pool by release date.
// ----------------------------------------------------------------
export async function getAutoPick(
  pool: Movie[],
  queue: string[]  // ordered list of movie IDs in the team's queue
): Promise<Movie | null> {
  if (pool.length === 0) return null

  // Try each queued movie in order
  const poolIds = new Set(pool.map((m) => m.id))
  for (const movieId of queue) {
    if (poolIds.has(movieId)) {
      return pool.find((m) => m.id === movieId) ?? null
    }
  }

  // Fallback: first movie by release date
  return pool[0]
}

// ----------------------------------------------------------------
// Randomise draft order (for order_type = 'random')
// ----------------------------------------------------------------
export function randomiseDraftOrder(
  teamIds: string[]
): { teamId: string; position: number }[] {
  const shuffled = [...teamIds]
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]]
  }
  return shuffled.map((teamId, idx) => ({ teamId, position: idx + 1 }))
}

// ----------------------------------------------------------------
// Reverse-standings order (for order_type = 'reverse_standings')
// Worst team picks first (like NFL waiver priority).
// ----------------------------------------------------------------
export function reverseStandingsOrder(
  standings: { teamId: string; totalPoints: number }[]
): { teamId: string; position: number }[] {
  const sorted = [...standings].sort((a, b) => a.totalPoints - b.totalPoints)
  return sorted.map((s, idx) => ({ teamId: s.teamId, position: idx + 1 }))
}

// ----------------------------------------------------------------
// Pick timer helper
// Returns true if the team has exceeded their pick_seconds allowance.
// ----------------------------------------------------------------
export function isPickTimedOut(
  turnStartedAt: Date,
  pickSeconds: number
): boolean {
  const elapsed = (Date.now() - turnStartedAt.getTime()) / 1000
  return elapsed > pickSeconds
}