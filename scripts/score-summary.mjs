export const modeNames = ['ITG', 'EX', 'HardEX'];
export const isScoredClear = (score) => score?.grade && score.grade !== 'F' && Number.isFinite(score.score);

export function scoreCard(play, mode) {
  const { id, day, title, artist, banner, meter, style, difficulty, hash } = play;
  return { id, day, title, artist, banner, meter, style, difficulty, hash, ...play.scores[mode] };
}

export function rankedGains(plays, mode, minimumClears) {
  const byChart = new Map();
  for (const play of plays) {
    const score = play.scores[mode];
    if (!play.title || !isScoredClear(score) || score.rate !== 1 || play.disabledWindows !== 'None') continue;
    if (!byChart.has(play.hash)) byChart.set(play.hash, []);
    byChart.get(play.hash).push(play);
  }
  const gains = [];
  for (const attempts of byChart.values()) {
    if (attempts.length < minimumClears) continue;
    const [opening, ...later] = attempts;
    const best = later.reduce((top, play) => play.scores[mode].score > top.scores[mode].score ? play : top);
    const gain = Math.round((best.scores[mode].score - opening.scores[mode].score) * 100) / 100;
    if (gain > 0) gains.push({ opening: scoreCard(opening, mode), best: scoreCard(best, mode), gain, count: attempts.length });
  }
  return gains.sort((a, b) => b.gain - a.gain || b.best.score - a.best.score);
}
