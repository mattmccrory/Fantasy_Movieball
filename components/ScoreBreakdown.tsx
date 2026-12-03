// components/ScoreBreakdown.tsx
// Shows how the scoring formula produced a score for a given movie.

'use client'

import React, { useState } from 'react'
import type { ScoreBreakdown as Breakdown } from '@/lib/scoring'

interface Props {
  title:     string
  breakdown: Breakdown | null
  reason?:   string
}

export default function ScoreBreakdown({ title, breakdown, reason }: Props) {
  const [expanded, setExpanded] = useState(false)

  if (!breakdown) {
    return (
      <div className="rounded-lg border border-dashed border-gray-300 p-4 text-sm text-gray-500">
        <span className="font-medium">{title}</span> — {reason ?? 'Score unavailable'}
      </div>
    )
  }

  const rows = [
    { label: 'Box Office',         value: `$${breakdown.boxOfficeMillion.toFixed(1)}M` },
    { label: 'RT Rating',          value: `${breakdown.rtRating.toFixed(1)}` },
    { label: 'log₂(BO × 8.2^(BO/500))', value: breakdown.logTerm.toFixed(4) },
    { label: 'Rating multiplier',  value: breakdown.ratingMultiplier.toFixed(4) },
    { label: 'Base score (30 × log × mult)', value: breakdown.baseScore.toFixed(2) },
    { label: 'Oscar bonus',        value: `+${breakdown.oscarPoints}` },
    { label: 'Total points',       value: breakdown.totalPoints.toFixed(2), bold: true },
  ]

  return (
    <div className={`rounded-lg border p-4 text-sm ${
      breakdown.isNegative ? 'border-red-200 bg-red-50' : 'border-gray-200 bg-white'
    }`}>
      <div
        className="flex items-center justify-between cursor-pointer"
        onClick={() => setExpanded((v) => !v)}
      >
        <div>
          <span className="font-semibold text-gray-900">{title}</span>
          {breakdown.cappedAt45Days && (
            <span className="ml-2 text-xs text-orange-500 font-medium">45-day cap applied</span>
          )}
        </div>
        <div className="flex items-center gap-3">
          <span className={`text-lg font-bold ${
            breakdown.isNegative ? 'text-red-500' : 'text-indigo-600'
          }`}>
            {breakdown.totalPoints.toLocaleString(undefined, {
              minimumFractionDigits: 1,
              maximumFractionDigits: 1,
            })} pts
          </span>
          <span className="text-gray-400 text-xs">{expanded ? '▲' : '▼'}</span>
        </div>
      </div>

      {expanded && (
        <table className="mt-3 w-full text-xs text-gray-600">
          <tbody className="divide-y divide-gray-100">
            {rows.map((row) => (
              <tr key={row.label} className={row.bold ? 'font-bold text-gray-900' : ''}>
                <td className="py-1.5 pr-4 text-gray-500">{row.label}</td>
                <td className="py-1.5 text-right font-mono">{row.value}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {reason && (
        <p className="mt-2 text-xs text-orange-600">{reason}</p>
      )}
    </div>
  )
}