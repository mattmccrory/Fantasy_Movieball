// jobs/refreshScores.ts
// Vercel Cron Job — refreshes scores on a schedule.
// Configure in vercel.json:
// {
//   "crons": [{ "path": "/api/scores/recompute", "schedule": "0 */6 * * *" }]
// }
//
// This file is a helper you can also call directly (e.g. from a script).

export async function triggerScoreRefresh(seasonId: string) {
  const appUrl     = process.env.NEXT_PUBLIC_APP_URL
  const cronSecret = process.env.CRON_SECRET

  const res = await fetch(`${appUrl}/api/scores/recompute`, {
    method:  'POST',
    headers: {
      'Content-Type':  'application/json',
      'Authorization': `Bearer ${cronSecret}`,
    },
    body: JSON.stringify({ seasonId }),
  })

  if (!res.ok) {
    const err = await res.json()
    throw new Error(`Score refresh failed: ${err.error}`)
  }

  return res.json()
}
