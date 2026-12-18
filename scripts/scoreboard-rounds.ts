// Winners are recorded by physical side. Count only up to the first swap.
export function raceSwapRound(history: string) {
  let ct = 0
  let t = 0
  for (const winner of history) {
    if (winner === 'C') ct++
    if (winner === 'T') t++
    if (ct === 15 || t === 15) return ct + t
  }
  return 59 // No divider until the first team has 15 wins.
}

// Ranked CS 1.6 uses MR3 overtime; winTarget comes from the server feed.
export function scoreboardRounds(
  round: number,
  halfRounds: number,
  winTarget: number,
  overtimeHalf = 3,
  suddenDeath = false,
  history = ''
) {
  if (halfRounds === 30 && winTarget === 30) {
    return {
      overtime: false,
      start: 0,
      total: 59,
      current: Math.max(1, Math.min(round, 59)),
      half: raceSwapRound(history),
      label: round ? `ROUND ${round} / 59` : 'WAITING FOR ROUND',
      details: 'FIRST TO 30'
    }
  }
  const regulationRounds = halfRounds * 2 + (suddenDeath ? 1 : 0)
  const overtime = !suddenDeath && halfRounds > 0 && winTarget > halfRounds + 1
  const overtimeNumber = overtime
    ? Math.max(1, Math.floor((winTarget - halfRounds - 1) / overtimeHalf))
    : 0
  const start = overtime ? regulationRounds + (overtimeNumber - 1) * overtimeHalf * 2 : 0
  const total = overtime ? overtimeHalf * 2 : regulationRounds
  const current = Math.max(1, Math.min(round - start, total))
  return {
    overtime,
    start,
    total,
    current,
    half: overtime ? overtimeHalf : halfRounds,
    label: overtime
      ? `OVERTIME ${overtimeNumber} · ROUND ${current} / ${total}`
      : round
        ? `ROUND ${round} / ${regulationRounds}`
        : 'WAITING FOR ROUND',
    details: overtime
      ? `WIN ${overtimeHalf + 1} OF ${total} · FIRST TO ${winTarget} · SWAP AFTER ${overtimeHalf} · TIE → NEXT OVERTIME`
      : `HALF ${halfRounds} · FIRST TO ${winTarget}`
  }
}

export function lossBonusSegments(bonus: number | null) {
  // GoldSrc caps the payout at $3,000 (not CS:GO's $3,400).
  if (bonus === null || bonus < 1400) return 0
  if (bonus >= 3000) return 5
  return Math.min(4, Math.floor((bonus - 1400) / 500) + 1)
}

export function targetRoundMarkers(
  completedRounds: number,
  winTarget: number,
  ctWins: number | null,
  tWins: number | null
): { ct: number; t: number } {
  if (winTarget <= 0 || Math.max(ctWins ?? 0, tWins ?? 0) >= winTarget) return { ct: -1, t: -1 }
  const leader = Math.max(ctWins ?? -1, tWins ?? -1)
  const marker = (wins: number | null): number =>
    wins !== null && wins === leader ? completedRounds + (winTarget - wins) - 1 : -1
  return { ct: marker(ctWins), t: marker(tWins) }
}

export function sideAtRound(index: number, half: number, overtimeHalf = 3) {
  if (index < half) return 0
  if (overtimeHalf === 0 || index < half * 2) return 1
  return 1 + Math.floor((index - half * 2 + overtimeHalf) / (overtimeHalf * 2))
}

export function currentSideWinner(
  winner: string,
  historyIndex: number,
  currentIndex: number,
  half: number,
  overtimeHalf = 3,
  sidesSwapped?: boolean
) {
  return (sideAtRound(historyIndex, half, overtimeHalf) -
    (sidesSwapped === undefined
      ? sideAtRound(currentIndex, half, overtimeHalf)
      : Number(sidesSwapped))) %
    2 ===
    0
    ? winner
    : winner === 'C'
      ? 'T'
      : 'C'
}

export function scoreByHalf(
  history: string,
  half: number,
  currentIndex: number,
  overtimeHalf = 3,
  sidesSwapped?: boolean,
  suddenDeath = false
) {
  const end = overtimeHalf === 0 ? history.length : half * 2 + (suddenDeath ? 1 : 0)
  return [
    { label: '1st', start: 0, end: half },
    { label: '2nd', start: half, end },
    { label: 'OT', start: end, end: history.length }
  ].map(({ label, start, end }) => {
    let ct = 0,
      t = 0
    for (let index = start; index < Math.min(end, history.length); index++) {
      const winner = currentSideWinner(
        history[index],
        index,
        currentIndex,
        half,
        overtimeHalf,
        sidesSwapped
      )
      if (winner === 'C') ct++
      else if (winner === 'T') t++
    }
    return { label, ct, t }
  })
}
