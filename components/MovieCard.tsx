// components/MovieCard.tsx
// Movie tile used in the draft pool, waiver list, and roster views.

'use client'

import React from 'react'

export type MovieStatus = 'upcoming' | 'released' | 'cancelled' | 'delayed'
export type ScoringStatus = 'scored' | 'no_data' | 'zero_box_office' | 'cancelled' | 'delayed' | 'unreleased'

export interface MovieCardProps {
  movieId:        string
  title:          string
  releaseDate:    string | null
  description:    string | null
  trailerUrl:     string | null
  tags:           string[]
  movieStatus:    MovieStatus
  points:         number | null
  scoringStatus:  ScoringStatus
  owner?:         string | null     // team name if drafted
  onSelect?:      (movieId: string) => void
  isSelected?:    boolean
  compact?:       boolean
}

const tagColors: Record<string, string> = {
  franchise: 'bg-blue-100 text-blue-700',
  animated:  'bg-yellow-100 text-yellow-700',
  comedy:    'bg-green-100 text-green-700',
  horror:    'bg-red-100 text-red-700',
  A24:       'bg-purple-100 text-purple-700',
  indie:     'bg-purple-100 text-purple-700',
  default:   'bg-gray-100 text-gray-600',
}

const statusBadge: Record<MovieStatus, { label: string; color: string }> = {
  upcoming:  { label: 'Upcoming',  color: 'bg-blue-50 text-blue-600 border-blue-200' },
  released:  { label: 'Released',  color: 'bg-green-50 text-green-600 border-green-200' },
  cancelled: { label: 'Cancelled', color: 'bg-red-50 text-red-600 border-red-200' },
  delayed:   { label: 'Delayed',   color: 'bg-orange-50 text-orange-600 border-orange-200' },
}

export default function MovieCard({
  movieId, title, releaseDate, description, trailerUrl,
  tags, movieStatus, points, scoringStatus, owner,
  onSelect, isSelected = false, compact = false,
}: MovieCardProps) {
  const badge = statusBadge[movieStatus]
  const isDrafted = !!owner

  const pointsDisplay =
    scoringStatus === 'scored' && points != null
      ? points.toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 })
      : '---'

  const pointsColor =
    points == null       ? 'text-gray-400' :
    points < 0           ? 'text-red-500'  :
    points >= 200        ? 'text-green-600' :
    'text-indigo-600'

  return (
    <div
      onClick={() => onSelect?.(movieId)}
      className={[
        'rounded-xl border p-4 shadow-sm transition-all',
        isSelected
          ? 'border-indigo-500 ring-2 ring-indigo-300 bg-indigo-50'
          : 'border-gray-200 bg-white hover:border-indigo-300 hover:shadow',
        onSelect ? 'cursor-pointer' : '',
        isDrafted ? 'opacity-60' : '',
      ].join(' ')}
    >
      {/* Header row */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex-1 min-w-0">
          <h3 className="font-semibold text-gray-900 truncate">{title}</h3>
          {releaseDate && (
            <p className="text-xs text-gray-400 mt-0.5">
              {new Date(releaseDate).toLocaleDateString('en-US', {
                month: 'short', day: 'numeric', year: 'numeric',
              })}
            </p>
          )}
        </div>
        <div className={`text-right shrink-0`}>
          <span className={`text-lg font-bold ${pointsColor}`}>{pointsDisplay}</span>
          <p className="text-xs text-gray-400">pts</p>
        </div>
      </div>

      {/* Status badge */}
      <div className="mt-2 flex flex-wrap gap-1 items-center">
        <span className={`text-xs px-2 py-0.5 rounded-full border font-medium ${badge.color}`}>
          {badge.label}
        </span>
        {isDrafted && (
          <span className="text-xs px-2 py-0.5 rounded-full bg-gray-100 text-gray-500 border border-gray-200">
            {owner}
          </span>
        )}
      </div>

      {/* Tags */}
      {tags.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1">
          {tags.map((tag) => (
            <span
              key={tag}
              className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                tagColors[tag] ?? tagColors.default
              }`}
            >
              {tag}
            </span>
          ))}
        </div>
      )}

      {/* Description (non-compact) */}
      {!compact && description && (
        <p className="mt-2 text-xs text-gray-500 line-clamp-2">{description}</p>
      )}

      {/* Trailer link */}
      {!compact && trailerUrl && (
        <a
          href={trailerUrl}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => e.stopPropagation()}
          className="mt-2 inline-block text-xs text-indigo-500 hover:underline"
        >
          ▶ Watch Trailer
        </a>
      )}
    </div>
  )
}