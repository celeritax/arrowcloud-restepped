import { modeNames, scoreCard } from './score-summary.mjs';

const difficultyNames = { medium: 'Medium', hard: 'Hard', challenge: 'Expert' };
const pointBands = [
  [0, 80, 200], [80, 85, 100], [85, 90, 100], [90, 92, 100], [92, 94, 100],
  [94, 96, 100], [96, 98, 100], [98, 99, 100], [99, 100, 100],
];

export function scoreToPackPoints(score) {
  return pointBands.reduce((sum, [from, to, points]) =>
    sum + Math.max(0, Math.min(score, to) - from) / (to - from) * points, 0);
}

function divisionCharts(simfiles, difficulties) {
  const hashes = new Map(difficulties.map((key) => [key, new Set()]));
  for (const simfile of simfiles) {
    for (const [key, slot] of Object.entries(simfile.charts)) {
      // Older API responses are keyed by difficulty. Current responses group those slots by play style.
      const slots = slot.hash ? [[key, slot]] : Object.entries(slot);
      for (const [difficulty, chart] of slots) {
        if (chart?.hash) hashes.get(difficulty)?.add(chart.hash);
      }
    }
  }
  return hashes;
}

function scoreHistory(plays, inPeriod, board, mode, playerId, publishedAt) {
  if (!board) return null;
  const best = new Map();
  const days = new Map();
  let total = 0;
  let checkedTotal = 0;
  let checkedCharts = 0;
  let start = null;
  let last = null;
  let mostImproved = null;
  let rankedPlays = 0;
  const rankedCharts = new Set();
  for (const play of plays) {
    const score = play.scores[mode]?.score;
    if (!Number.isFinite(score) || score < 0 || score > 100) continue;
    const isInPeriod = inPeriod(play.day);
    if (isInPeriod) {
      rankedPlays++;
      rankedCharts.add(play.hash);
      if (!start && best.size) start = { day: play.day, points: total, charts: best.size };
      last = { day: play.day, points: total, charts: best.size };
    }
    const prior = best.get(play.hash);
    if (score <= (prior ?? -1)) continue;
    const gain = scoreToPackPoints(score) - scoreToPackPoints(prior ?? 0);
    total += gain;
    best.set(play.hash, score);
    if (Date.parse(play.time) <= Date.parse(publishedAt)) {
      checkedTotal = total;
      checkedCharts = best.size;
    }
    if (!isInPeriod) continue;
    const entry = { day: play.day, points: total, charts: best.size };
    start ??= entry;
    last = entry;
    days.set(play.day, entry);
    if (prior !== undefined && (!mostImproved || gain > mostImproved.points)) {
      mostImproved = { ...scoreCard(play, mode), fromScore: prior, points: gain };
    }
  }
  if (!start) return null;

  const ranking = board.rankings.find(({ userId }) => userId === playerId);
  const current = ranking ? {
    rank: ranking.rank, participants: board.totalParticipants, points: ranking.totalScore,
    charts: ranking.chartsPlayed, asOf: publishedAt,
  } : null;
  const opponents = board.rankings.filter(({ userId }) => userId !== playerId);
  const matchesSnapshot = current && Math.abs(checkedTotal - current.points) < .02 && checkedCharts === current.charts;
  const completeField = current && board.rankings.length === board.totalParticipants;
  const annotate = (entry) => ({
    ...entry,
    rank: matchesSnapshot && completeField
      ? 1 + opponents.filter(({ totalScore }) => totalScore - entry.points > .000001).length
      : null,
  });
  const first = annotate(start);
  const end = annotate(last);
  return {
    plays: rankedPlays, charts: rankedCharts.size, first, end, current, matchesSnapshot: Boolean(matchesSnapshot),
    history: [...days.values()].map(annotate),
    pointsGained: Math.max(0, end.points - first.points),
    estimatedPlacesGained: end.rank === null ? null : first.rank - end.rank,
    mostImproved,
  };
}

export async function buildPackRecap(request, allPlays, inPeriod, playerId) {
  const catalog = await request('/packs', { eligibleOnly: true, limit: 100 });
  if (!Array.isArray(catalog.data) || catalog.meta.hasNextPage) {
    throw new Error('Arrow Cloud did not return the full list of leaderboard packs.');
  }
  const plays = [...allPlays].sort((a, b) => Date.parse(a.time) - Date.parse(b.time) || a.id - b.id);
  const boards = [];
  for (let offset = 0; offset < catalog.data.length; offset += 3) {
    const packs = await Promise.all(catalog.data.slice(offset, offset + 3).map(async ({ id }) => {
      const [pack, details] = await Promise.all([
        request(`/pack/${id}`), request(`/pack/${id}/player-scores`, { userIds: playerId }),
      ]);
      if (!pack.packLeaderboard) return [];
      const { leaderboards, generatedAt } = pack.packLeaderboard;
      const difficulties = Object.keys(difficultyNames).filter((key) => leaderboards[key]);
      const charts = divisionCharts(details.simfiles, difficulties);
      const divisions = [];
      for (const difficulty of difficulties) {
        const chartHashes = charts.get(difficulty);
        const matching = plays.filter(({ hash }) => chartHashes.has(hash));
        if (!matching.some(({ day }) => inPeriod(day))) continue;
        const scoring = Object.fromEntries(modeNames.map((mode) => [mode, scoreHistory(
          matching, inPeriod, leaderboards[difficulty][mode], mode, playerId, generatedAt,
        )]));
        if (!Object.values(scoring).some(Boolean)) continue;
        divisions.push({
          key: `${id}-${difficulty}`, packId: id, name: pack.name, difficulty: difficultyNames[difficulty],
          availableCharts: chartHashes.size, scoring,
        });
      }
      return divisions;
    }));
    boards.push(...packs.flat());
  }
  return { boards };
}
