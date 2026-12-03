// components/DraftBoard.tsx
// Live snake-draft grid showing all picks in round/pick order.
// Subscribes to Supabase Realtime for live updates during the draft.

'use client'

import React, { useEffect, useState } from 'react'
import { supabase } from '@/config/supabaseClient'

export interface DraftPick {
  pickNumber:  number
  roundNumber: number
  teamId:      string
  teamName:    string
  movieId:     string
  movieTitle:  string
  pickedAt:    string
}

export interface DraftSlot {
  pickNumber:  number
  roundNumber: number
  teamId:      string
  teamName:    string
  pick:        DraftPick | null   // null = not yet made
  isCurrent:  boolean
}

interface Props {
  draftId:       string
  slots:         DraftSlot[]      // full snake order pre-computed
  currentTeamId?: string         // the logged-in user's team ID
  pickSeconds:   number
  onPick?:       (movieId: string) => void
}

export default function DraftBoard({
  draftId, slots, currentTeamId, pickSeconds, onPick,
}: Props) {
  const [liveSlots, setLiveSlots] = useState<DraftSlot[]>(slots)
  const [timeLeft, setTimeLeft]   = useState<number>(pickSeconds)

  // Group slots into rounds
  const rounds = Array.from(
    new Set(liveSlots.map((s) => s.roundNumber))
  ).sort((a, b) => a - b)

  const currentSlot = liveSlots.find((s) => s.isCurrent)
  const isMyTurn    = currentSlot?.teamId === currentTeamId

  // ---- Realtime subscription to new picks ----
  useEffect(() => {
    const channel = supabase
      .channel(`draft-${draftId}`)
      .on(
        'postgres_changes',
        {
          event:  'INSERT',
          schema: 'public',
          table:  'draft_picks',
          filter: `draft_id=eq.${draftId}`,
        },
        (payload) => {
          const newPick = payload.new as any
          setLiveSlots((prev) =>
            prev.map((slot) => {
              if (slot.pickNumber === newPick.pick_number) {
                return {
                  ...slot,
                  pick: {
                    pickNumber:  newPick.pick_number,
                    roundNumber: newPick.round_number,
                    teamId:      newPick.team_id,
                    teamName:    slot.teamName,
                    movieId:     newPick.movie_id,
                    movieTitle:  '…',   // Will be enriched by parent
                    pickedAt:    newPick.picked_at,
                  },
                  isCurrent: false,
                }
              }
              // The next slot becomes current
              if (slot.pickNumber === newPick.pick_number + 1) {
                return { ...slot, isCurrent: true }
              }
              return slot
            })
          )
          setTimeLeft(pickSeconds)
        }
      )
      .subscribe()

    return () => { supabase.removeChannel(channel) }
  }, [draftId, pickSeconds])

  // ---- Pick timer countdown ----
  useEffect(() => {
    if (!currentSlot) return
    setTimeLeft(pickSeconds)
    const interval = setInterval(() => {
      setTimeLeft((t) => Math.max(0, t - 1))
    }, 1000)
    return () => clearInterval(interval)
  }, [currentSlot?.pickNumber, pickSeconds])

  return (
    <div className="space-y-4">
      {/* Turn indicator */}
      {currentSlot && (
        <div className={`rounded-xl p-4 border ${
          isMyTurn
            ? 'bg-indigo-50 border-indigo-300'
            : 'bg-gray-50 border-gray-200'
        }`}>
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium text-gray-500">On the clock</p>
              <p className={`text-lg font-bold ${isMyTurn ? 'text-indigo-700' : 'text-gray-800'}`}>
                {isMyTurn ? '🎬 Your turn!' : currentSlot.teamName}
              </p>
              <p className="text-xs text-gray-400">
                Round {currentSlot.roundNumber} · Pick {currentSlot.pickNumber}
              </p>
            </div>
            <div className={`text-3xl font-bold tabular-nums ${
              timeLeft <= 10 ? 'text-red-500 animate-pulse' : 'text-gray-700'
            }`}>
              {timeLeft}s
            </div>
          </div>
          {isMyTurn && onPick && (
            <p className="mt-2 text-xs text-indigo-500">
              Select a movie from the pool below to make your pick.
            </p>
          )}
        </div>
      )}

      {/* Draft grid */}
      <div className="overflow-x-auto">
        {rounds.map((round) => {
          const roundSlots = liveSlots.filter((s) => s.roundNumber === round)
          return (
            <div key={round} className="mb-2">
              <p className="text-xs font-semibold text-gray-400 mb-1 uppercase tracking-wide">
                Round {round}
              </p>
              <div className="flex gap-2 flex-wrap">
                {roundSlots.map((slot) => (
                  <div
                    key={slot.pickNumber}
                    className={[
                      'rounded-lg border px-3 py-2 min-w-[140px] text-xs',
                      slot.isCurrent
                        ? 'border-indigo-400 bg-indigo-50 ring-2 ring-indigo-200'
                        : slot.pick
                        ? 'border-gray-200 bg-white'
                        : 'border-dashed border-gray-200 bg-gray-50',
                    ].join(' ')}
                  >
                    <p className="font-semibold text-gray-500 truncate">{slot.teamName}</p>
                    {slot.pick ? (
                      <p className="font-bold text-gray-900 truncate mt-0.5">
                        {slot.pick.movieTitle}
                      </p>
                    ) : slot.isCurrent ? (
                      <p className="text-indigo-400 italic mt-0.5">Picking…</p>
                    ) : (
                      <p className="text-gray-300 mt-0.5">—</p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}