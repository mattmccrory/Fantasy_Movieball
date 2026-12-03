// lib/waiverLogic.ts
// Waiver wire rules for Fantasy Movieball.
// Handles: eligibility checks, submission, processing/approval.

import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database'

type DB             = Database['public']
type WaiverRequest  = DB['Tables']['waiver_requests']['Row']
type RosterSlot     = DB['Tables']['roster_slots']['Row']
type Movie          = DB['Tables']['movies']['Row']
type Season         = DB['Tables']['seasons']['Row']

// ----------------------------------------------------------------
// Eligibility checks before allowing a waiver submission
// Returns null if eligible, or an error string if not.
// ----------------------------------------------------------------
export async function checkWaiverEligibility(
  supabase: SupabaseClient<Database>,
  params: {
    seasonId: string
    teamId: string
    addMovieId: string
    dropMovieId: string | null
  }
): Promise<string | null> {
  const { seasonId, teamId, addMovieId, dropMovieId } = params

  // 1. Load the movie being added
  const { data: addMovie, error: movieErr } = await supabase
    .from('movies')
    .select('id, title, release_date, status')
    .eq('id', addMovieId)
    .single()

  if (movieErr || !addMovie) return 'Movie not found.'

  // 2. Movie must not be released yet — once released it is locked [1]
  if (addMovie.status === 'released') {
    return `"${addMovie.title}" has already been released and cannot be added via waiver.`
  }
  if (addMovie.status === 'cancelled') {
    return `"${addMovie.title}" has been cancelled.`
  }

  // 3. Movie must not already be on any team's roster in this season
  const { data: alreadyOwned } = await supabase
    .from('roster_slots')
    .select('id, teams!inner(season_id)')
    .eq('movie_id', addMovieId)
    .is('dropped_at', null)
    .eq('teams.season_id', seasonId)
    .maybeSingle()

  if (alreadyOwned) return 'That movie is already on a roster in this league.'

  // 4. Movie must not already be in a pending waiver for this season
  const { data: pendingWaiver } = await supabase
    .from('waiver_requests')
    .select('id')
    .eq('season_id', seasonId)
    .eq('add_movie_id', addMovieId)
    .eq('status', 'pending')
    .maybeSingle()

  if (pendingWaiver) return 'Another team already has a pending waiver claim for this movie.'

  // 5. If the team has a full roster, they must drop a movie
  const { data: season } = await supabase
    .from('seasons')
    .select('max_roster_size')
    .eq('id', seasonId)
    .single()

  if (season?.max_roster_size) {
    const { count: rosterCount } = await supabase
      .from('roster_slots')
      .select('id', { count: 'exact', head: true })
      .eq('team_id', teamId)
      .is('dropped_at', null)

    if ((rosterCount ?? 0) >= season.max_roster_size && !dropMovieId) {
      return `Your roster is full (${season.max_roster_size} movies). You must drop a movie to add one.`
    }
  }

  // 6. If dropping, make sure the team actually owns that movie
  if (dropMovieId) {
    const { data: slot } = await supabase
      .from('roster_slots')
      .select('id')
      .eq('team_id', teamId)
      .eq('movie_id', dropMovieId)
      .is('dropped_at', null)
      .maybeSingle()

    if (!slot) return 'You do not own the movie you are trying to drop.'
  }

  return null  // All checks passed
}

// ----------------------------------------------------------------
// Submit a waiver request
// ----------------------------------------------------------------
export async function submitWaiverRequest(
  supabase: SupabaseClient<Database>,
  params: {
    seasonId: string
    teamId: string
    addMovieId: string
    dropMovieId: string | null
  }
): Promise<{ data: WaiverRequest | null; error: string | null }> {
  const eligibilityError = await checkWaiverEligibility(supabase, params)
  if (eligibilityError) return { data: null, error: eligibilityError }

  const { data, error } = await supabase
    .from('waiver_requests')
    .insert({
      season_id:     params.seasonId,
      team_id:       params.teamId,
      add_movie_id:  params.addMovieId,
      drop_movie_id: params.dropMovieId,
      status:        'pending',
    })
    .select()
    .single()

  if (error) return { data: null, error: error.message }
  return { data, error: null }
}

// ----------------------------------------------------------------
// Process (approve or deny) a pending waiver request
// Called by the commissioner or by the scheduled job.
// ----------------------------------------------------------------
export async function processWaiverRequest(
  supabase: SupabaseClient<Database>,
  waiverRequestId: string,
  approve: boolean
): Promise<{ error: string | null }> {
  const { data: waiver, error: fetchErr } = await supabase
    .from('waiver_requests')
    .select('*')
    .eq('id', waiverRequestId)
    .single()

  if (fetchErr || !waiver) return { error: 'Waiver request not found.' }
  if (waiver.status !== 'pending') return { error: 'Waiver request is no longer pending.' }

  if (!approve) {
    await supabase
      .from('waiver_requests')
      .update({ status: 'denied', resolved_at: new Date().toISOString() })
      .eq('id', waiverRequestId)
    return { error: null }
  }

  // Re-run eligibility in case something changed since submission
  const eligibilityError = await checkWaiverEligibility(supabase, {
    seasonId:    waiver.season_id,
    teamId:      waiver.team_id,
    addMovieId:  waiver.add_movie_id,
    dropMovieId: waiver.drop_movie_id,
  })

  if (eligibilityError) {
    await supabase
      .from('waiver_requests')
      .update({ status: 'denied', resolved_at: new Date().toISOString() })
      .eq('id', waiverRequestId)
    return { error: `Denied on re-check: ${eligibilityError}` }
  }

  // Execute the roster changes in a transaction-like sequence
  const now = new Date().toISOString()

  // Drop the movie if specified
  if (waiver.drop_movie_id) {
    const { error: dropErr } = await supabase
      .from('roster_slots')
      .update({ dropped_at: now })
      .eq('team_id', waiver.team_id)
      .eq('movie_id', waiver.drop_movie_id)
      .is('dropped_at', null)

    if (dropErr) return { error: `Failed to drop movie: ${dropErr.message}` }
  }

  // Add the new movie
  const { error: addErr } = await supabase
    .from('roster_slots')
    .insert({
      team_id:       waiver.team_id,
      movie_id:      waiver.add_movie_id,
      draft_pick_id: null,
      source:        'waiver',
    })

  if (addErr) return { error: `Failed to add movie: ${addErr.message}` }

  // Mark request as approved
  await supabase
    .from('waiver_requests')
    .update({ status: 'approved', resolved_at: now })
    .eq('id', waiverRequestId)

  return { error: null }
}

// ----------------------------------------------------------------
// Fetch all pending waivers for a season, ordered by submission time
// (first-come-first-served tiebreak) [1]
// ----------------------------------------------------------------
export async function getPendingWaivers(
  supabase: SupabaseClient<Database>,
  seasonId: string
): Promise<WaiverRequest[]> {
  const { data, error } = await supabase
    .from('waiver_requests')
    .select('*')
    .eq('season_id', seasonId)
    .eq('status', 'pending')
    .order('submitted_at', { ascending: true })

  if (error) throw new Error(error.message)
  return data ?? []
}

// ----------------------------------------------------------------
// Cancel a waiver request (by the team who submitted it)
// ----------------------------------------------------------------
export async function cancelWaiverRequest(
  supabase: SupabaseClient<Database>,
  waiverRequestId: string,
  requestingTeamId: string
): Promise<{ error: string | null }> {
  const { data: waiver } = await supabase
    .from('waiver_requests')
    .select('team_id, status')
    .eq('id', waiverRequestId)
    .single()

  if (!waiver) return { error: 'Waiver request not found.' }
  if (waiver.team_id !== requestingTeamId) return { error: 'You can only cancel your own waiver requests.' }
  if (waiver.status !== 'pending') return { error: 'Only pending requests can be cancelled.' }

  await supabase
    .from('waiver_requests')
    .update({ status: 'cancelled', resolved_at: new Date().toISOString() })
    .eq('id', waiverRequestId)

  return { error: null }
}