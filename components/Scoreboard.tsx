// components/Scoreboard.tsx
// League standings table showing team rank, name, and total points.

'use client'

import React from 'react'

export interface TeamStanding {
  rank:        number
  teamId:      string
  teamName:    string
  ownerName:   string
  totalPoints: number
  movieCount:  number
}

interface Props {
  standings:  TeamStanding[]
  isLoading?: boolean
}

export default function Scoreboard({ standings, isLoading = false }: Props) {
  if (isLoading) {
    return (
      <div className="animate-pulse space-y-2">
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="h-12 bg-gray-200 rounded" />
        ))}
      </div>
    )
  }

  if (!standings.length) {
    return <p className="text-gray-500 text-sm">No standings yet.</p>
  }

  return (
    <div className="overflow-x-auto rounded-lg border border-gray-200 shadow-sm">
      <table className="min-w-full divide-y divide-gray-200 text-sm">
        <thead className="bg-gray-50">
          <tr>
            <th className="px-4 py-3 text-left font-semibold text-gray-600 w-12">#</th>
            <th className="px-4 py-3 text-left font-semibold text-gray-600">Team</th>
            <th className="px-4 py-3 text-left font-semibold text-gray-600">Manager</th>
            <th className="px-4 py-3 text-right font-semibold text-gray-600">Movies</th>
            <th className="px-4 py-3 text-right font-semibold text-gray-600">Points</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100 bg-white">
          {standings.map((team) => (
            <tr
              key={team.teamId}
              className="hover:bg-indigo-50 transition-colors cursor-pointer"
            >
              <td className="px-4 py-3 font-bold text-gray-400">
                {team.rank === 1 ? '🏆' : team.rank}
              </td>
              <td className="px-4 py-3">
                <a
                  href={`/team/${team.teamId}`}
                  className="font-semibold text-indigo-600 hover:underline"
                >
                  {team.teamName}
                </a>
              </td>
              <td className="px-4 py-3 text-gray-600">{team.ownerName}</td>
              <td className="px-4 py-3 text-right text-gray-500">{team.movieCount}</td>
              <td className="px-4 py-3 text-right font-bold text-gray-900">
                {team.totalPoints.toLocaleString(undefined, {
                  minimumFractionDigits: 1,
                  maximumFractionDigits: 1,
                })}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}