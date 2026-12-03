// components/WaiverForm.tsx
// Drop/add waiver submission form.

'use client'

import React, { useState } from 'react'

interface Movie { id: string; title: string; releaseDate: string | null }

interface Props {
  seasonId:      string
  teamId:        string
  rosterMovies:  Movie[]    // movies currently on this team's roster
  availableMovies: Movie[]  // undrafted, unreleased movies
  onSubmit: (params: {
    addMovieId:  string
    dropMovieId: string | null
  }) => Promise<{ error: string | null }>
  maxRosterSize?: number | null
}

export default function WaiverForm({
  rosterMovies, availableMovies, onSubmit, maxRosterSize,
}: Props) {
  const [addMovieId, setAddMovieId]   = useState('')
  const [dropMovieId, setDropMovieId] = useState('')
  const [loading, setLoading]         = useState(false)
  const [error, setError]             = useState<string | null>(null)
  const [success, setSuccess]         = useState(false)

  const rosterFull =
    maxRosterSize != null && rosterMovies.length >= maxRosterSize

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!addMovieId) return
    setLoading(true)
    setError(null)
    setSuccess(false)

    const result = await onSubmit({
      addMovieId,
      dropMovieId: dropMovieId || null,
    })

    setLoading(false)
    if (result.error) {
      setError(result.error)
    } else {
      setSuccess(true)
      setAddMovieId('')
      setDropMovieId('')
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="space-y-4 rounded-xl border border-gray-200 bg-white p-6 shadow-sm"
    >
      <h2 className="text-base font-semibold text-gray-900">Submit Waiver Claim</h2>

      {/* Movie to Add */}
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">
          Pick up movie
        </label>
        <select
          value={addMovieId}
          onChange={(e) => setAddMovieId(e.target.value)}
          required
          className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
        >
          <option value="">Select a movie…</option>
          {availableMovies.map((m) => (
            <option key={m.id} value={m.id}>
              {m.title}{m.releaseDate ? ` (${m.releaseDate})` : ''}
            </option>
          ))}
        </select>
      </div>

      {/* Movie to Drop */}
      {(rosterFull || rosterMovies.length > 0) && (
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">
            Drop movie {rosterFull && <span className="text-red-500">*required (roster full)</span>}
          </label>
          <select
            value={dropMovieId}
            onChange={(e) => setDropMovieId(e.target.value)}
            required={rosterFull}
            className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
          >
            <option value="">— Keep all current movies —</option>
            {rosterMovies.map((m) => (
              <option key={m.id} value={m.id}>{m.title}</option>
            ))}
          </select>
        </div>
      )}

      {error && (
        <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
          {error}
        </p>
      )}
      {success && (
        <p className="text-sm text-green-700 bg-green-50 border border-green-200 rounded-lg px-3 py-2">
          Waiver claim submitted! It will be reviewed shortly.
        </p>
      )}

      <button
        type="submit"
        disabled={loading || !addMovieId}
        className="w-full rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50 transition-colors"
      >
        {loading ? 'Submitting…' : 'Submit Claim'}
      </button>
    </form>
  )
}