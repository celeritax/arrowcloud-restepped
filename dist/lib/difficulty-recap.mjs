import { isScoredClear, modeNames, scoreCard } from './score-summary.mjs';

export const difficultyBucket = (meter) => meter > 30 ? null : meter;

export function buildDifficultyLevels(plays, tagsByChart) {
  const byLevel = new Map();
  for (const play of plays) {
    const meter = difficultyBucket(play.meter);
    if (!byLevel.has(meter)) byLevel.set(meter, []);
    byLevel.get(meter).push(play);
  }
  return Array.from(byLevel, ([meter, attempts]) => {
    const scoring = {};
    for (const mode of modeNames) {
      const clears = attempts.filter((play) => isScoredClear(play.scores[mode]));
      const bestByChart = new Map();
      for (const play of clears) {
        const best = bestByChart.get(play.hash);
        if (!best || play.scores[mode].score > best.scores[mode].score) {
          bestByChart.set(play.hash, play);
        }
      }
      const topClears = [...bestByChart.values()].sort((a, b) => b.scores[mode].score - a.scores[mode].score)
        .slice(0, 5).map((play) => ({ ...scoreCard(play, mode), meter, tags: tagsByChart?.get(play.hash) }));
      scoring[mode] = { clears: clears.length, clearedCharts: bestByChart.size, topClears };
    }
    return {
      meter,
      plays: attempts.length,
      charts: new Set(attempts.map(({ hash }) => hash)).size,
      stepsHit: attempts.reduce((sum, play) => sum + play.stepsHit, 0),
      scoring,
    };
  }).sort((a, b) => (b.meter ?? -Infinity) - (a.meter ?? -Infinity));
}
