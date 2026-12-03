// lib/scoring.ts
// Core scoring engine for Fantasy Movieball.
// Formula from planning doc [1]:
//   points = 30 × log2(BO × 8.2^(BO/500))
//            × (1 + (R-40)/250 + ((R-40)/200) × (600-BO)/700)
//            + oscar_points
//
// BO = domestic box office in $M
// R  = averaged RT rating (0-100)

export const SCORING_FORMULA_VERSION = '1.0.0'

// Max days a movie counts for scoring (45-day cap) [1]
export const MAX_DAYS_IN_THEATERS = 45

// ----------------------------------------------------------------
// Raw formula — returns null if data is missing or BO <= 0
// ----------------------------------------------------------------
export function computeRawScore(
  boxOfficeMillion: number | null | undefined,
  rtRating: number | null | undefined,
  oscarPoints: number = 0
): number | null {
  if (boxOfficeMillion == null || rtRating == null) return null
  if (boxOfficeMillion <= 0) return null

  const bo = boxOfficeMillion
  const r  = rtRating

  // log2(BO × 8.2^(BO/500))
  const innerProduct = bo * Math.pow(8.2, bo / 500)
  if (innerProduct <= 0) return null
  const logTerm = Math.log2(innerProduct)

  // Rating multiplier: 1 + (R-40)/250 + ((R-40)/200) × (600-BO)/700
  const ratingMultiplier =
    1 +
    (r - 40) / 250 +
    ((r - 40) / 200) * ((600 - bo) / 700)

  const score = 30 * logTerm * ratingMultiplier + oscarPoints

  // Round to 2 decimal places
  return Math.round(score * 100) / 100
}

// ----------------------------------------------------------------
// Score breakdown — useful for the ScoreBreakdown UI component
// ----------------------------------------------------------------
export interface ScoreBreakdown {
  formulaVersion: string
  boxOfficeMillion: number
  rtRating: number
  logTerm: number
  ratingMultiplier: number
  baseScore: number
  oscarPoints: number
  totalPoints: number
  isNegative: boolean
  cappedAt45Days: boolean
}

export function getScoreBreakdown(
  boxOfficeMillion: number,
  rtRating: number,
  oscarPoints: number = 0,
  daysInTheaters?: number
): ScoreBreakdown | null {
  if (boxOfficeMillion <= 0) return null

  const bo = boxOfficeMillion
  const r  = rtRating
  const cappedAt45Days = daysInTheaters != null && daysInTheaters >= MAX_DAYS_IN_THEATERS

  const innerProduct   = bo * Math.pow(8.2, bo / 500)
  const logTerm        = Math.log2(innerProduct)
  const ratingMultiplier =
    1 +
    (r - 40) / 250 +
    ((r - 40) / 200) * ((600 - bo) / 700)
  const baseScore  = Math.round(30 * logTerm * ratingMultiplier * 100) / 100
  const totalPoints = Math.round((baseScore + oscarPoints) * 100) / 100

  return {
    formulaVersion: SCORING_FORMULA_VERSION,
    boxOfficeMillion: bo,
    rtRating: r,
    logTerm:  Math.round(logTerm * 10000) / 10000,
    ratingMultiplier: Math.round(ratingMultiplier * 10000) / 10000,
    baseScore,
    oscarPoints,
    totalPoints,
    isNegative: totalPoints < 0,
    cappedAt45Days,
  }
}

// ----------------------------------------------------------------
// Edge case handler — returns a typed result + human-readable reason
// ----------------------------------------------------------------
export type ScoringStatus =
  | 'scored'
  | 'no_data'          // stats not yet entered
  | 'zero_box_office'  // BO entered but is 0 (shows "---")
  | 'cancelled'        // movie was cancelled
  | 'delayed'          // movie delayed past season end
  | 'unreleased'       // release date in the future

export interface ScoringResult {
  status: ScoringStatus
  points: number | null
  breakdown: ScoreBreakdown | null
  reason: string
}

export function scoreMovie(params: {
  movieStatus: 'upcoming' | 'released' | 'cancelled' | 'delayed'
  releaseDate: string | null
  boxOfficeMillion: number | null
  rtRating: number | null
  oscarPoints?: number
  daysInTheaters?: number
  seasonEndDate?: string
}): ScoringResult {
  const {
    movieStatus,
    releaseDate,
    boxOfficeMillion,
    rtRating,
    oscarPoints = 0,
    daysInTheaters,
    seasonEndDate,
  } = params

  // Cancelled film
  if (movieStatus === 'cancelled') {
    return { status: 'cancelled', points: null, breakdown: null, reason: 'Film was cancelled.' }
  }

  // Delayed past season end
  if (
    movieStatus === 'delayed' &&
    releaseDate &&
    seasonEndDate &&
    releaseDate > seasonEndDate
  ) {
    return {
      status: 'delayed',
      points: null,
      breakdown: null,
      reason: 'Film delayed past the season end date.',
    }
  }

  // Not yet released
  if (releaseDate && releaseDate > new Date().toISOString().slice(0, 10)) {
    return {
      status: 'unreleased',
      points: null,
      breakdown: null,
      reason: 'Film has not yet been released.',
    }
  }

  // No stats at all
  if (boxOfficeMillion == null || rtRating == null) {
    return { status: 'no_data', points: null, breakdown: null, reason: 'Awaiting data entry.' }
  }

  // Zero box office — formula produces an error (shows "---") [1]
  if (boxOfficeMillion <= 0) {
    return {
      status: 'zero_box_office',
      points: null,
      breakdown: null,
      reason: 'Box office is zero — score unavailable until real figures are entered.',
    }
  }

  const breakdown = getScoreBreakdown(boxOfficeMillion, rtRating, oscarPoints, daysInTheaters)
  if (!breakdown) {
    return { status: 'no_data', points: null, breakdown: null, reason: 'Score computation error.' }
  }

  return {
    status: 'scored',
    points: breakdown.totalPoints,
    breakdown,
    reason: breakdown.isNegative ? 'Negative score (poor reviews + low gross).' : '',
  }
}

// ----------------------------------------------------------------
// Batch scoring — takes an array of movies with their latest stats
// ----------------------------------------------------------------
export interface MovieScoreInput {
  movieId: string
  title: string
  movieStatus: 'upcoming' | 'released' | 'cancelled' | 'delayed'
  releaseDate: string | null
  boxOfficeMillion: number | null
  rtRating: number | null
  oscarPoints?: number
  daysInTheaters?: number
  seasonEndDate?: string
}

export function batchScore(movies: MovieScoreInput[]): Map<string, ScoringResult> {
  const results = new Map<string, ScoringResult>()
  for (const movie of movies) {
    results.set(movie.movieId, scoreMovie(movie))
  }
  return results
}

// ----------------------------------------------------------------
// Team total — sums scored movies on a roster
// ----------------------------------------------------------------
export function teamTotalPoints(scores: ScoringResult[]): number {
  return scores.reduce((sum, s) => sum + (s.points ?? 0), 0)
}