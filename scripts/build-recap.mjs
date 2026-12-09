import { writeFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';

const startDay = '2025-12-09';
const endDay = '2026-12-09';
const timeZone = 'Europe/Stockholm';
const playerId = '63d99d5c-2ea2-4c15-bfef-67f224c7f3d5';
const localDay = new Intl.DateTimeFormat('sv-SE', {
  year: 'numeric', month: '2-digit', day: '2-digit', timeZone,
});
const dayOf = (date) => localDay.format(new Date(date));
const inPeriod = (day) => day >= startDay && day < endDay;
const modeNames = ['ITG', 'EX', 'HardEX'];
const api = 'https://api.arrowcloud.dance';
const validRate = (rate) => Number(rate) > 0 && Number.isFinite(Number(rate));
const isScoredClear = (score) => score?.grade && score.grade !== 'F' && Number.isFinite(score.score);

async function getPlayerData(path, params) {
  const url = new URL(`/user/${playerId}${path}`, api);
  url.search = new URLSearchParams({ limit: 100, ...params });
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(25000) });
      if (!response.ok) throw new Error(`Arrow Cloud returned HTTP ${response.status} for ${url.pathname}, page ${params.page}`);
      return await response.json();
    } catch (error) {
      if (attempt === 2) throw error;
      await delay(1200 * (attempt + 1));
    }
  }
}

const page = (number) => getPlayerData('', {
  page: number, includeUnknown: true, orderBy: 'date', orderDirection: 'desc',
});

function compact(play) {
  const { chart, playId, createdAt, disabledWindows } = play;
  // Legacy scores may only carry the play speed on a rate-eligible leaderboard entry.
  const recordedRate = [play.musicRate, ...play.leaderboards.map(({ data }) => data?.musicRate)].find(validRate);
  const scores = Object.fromEntries(play.leaderboards
    .filter((entry) => modeNames.includes(entry.leaderboard) && entry.data?.score != null && entry.data.score !== '')
    .map(({ leaderboard, data }) => [
      leaderboard, {
        score: Number(data.score),
        rate: validRate(data.musicRate) ? Number(data.musicRate) : recordedRate != null ? Number(recordedRate) : null,
        grade: data.grade,
      },
    ]));
  const judgments = play.leaderboards.find(({ leaderboard }) => leaderboard === 'ITG')?.data?.judgments ?? {};
  const stepsHit = Object.entries(judgments).reduce((sum, [name, count]) =>
    name !== 'Miss' && typeof count === 'number' ? sum + count : sum, 0);
  return {
    id: playId, time: createdAt, day: dayOf(createdAt), scores, disabledWindows, stepsHit,
    hash: chart.hash, title: chart.title || null, artist: chart.artist || null,
    banner: chart.mdBannerUrl || chart.smBannerUrl || chart.bannerUrl || null,
    meter: chart.meter || null, style: chart.stepsType || null, difficulty: chart.difficulty || null,
  };
}

function countBy(plays, key) {
  const counts = new Map();
  for (const play of plays) {
    const value = key(play);
    counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return counts;
}

function scoreCard(play, mode) {
  const { id, day, title, artist, banner, meter, style, difficulty, hash } = play;
  return { id, day, title, artist, banner, meter, style, difficulty, hash, ...play.scores[mode] };
}

const quadPage = (number) => getPlayerData('/perfect-scores', { type: 'quads', page: number });
const [first, firstQuads] = await Promise.all([page(1), quadPage(1)]);
const { user, recentPlaysMeta, asOf } = first;
if (!asOf || user.id !== playerId) throw new Error('Unexpected profile response');
if (dayOf(asOf) < endDay) throw new Error('The one-year reporting window is still in progress.');
const all = user.recentPlays.map(compact);
for (let offset = 2; offset <= recentPlaysMeta.totalPages; offset += 4) {
  const pages = Array.from({ length: Math.min(4, recentPlaysMeta.totalPages - offset + 1) },
    (_, index) => page(offset + index));
  for (const result of await Promise.all(pages)) {
    if (result.recentPlaysMeta.total !== recentPlaysMeta.total) {
      throw new Error('The score history changed during capture. Run the snapshot again.');
    }
    all.push(...result.user.recentPlays.map(compact));
  }
}
if (new Set(all.map(({ id }) => id)).size !== recentPlaysMeta.total || all.length !== recentPlaysMeta.total) {
  throw new Error('The score history contains missing or duplicated records. Run the snapshot again.');
}

const plays = all.filter(({ day }) => inPeriod(day));
plays.sort((a, b) => Date.parse(a.time) - Date.parse(b.time) || a.id - b.id);
if (!plays.length) throw new Error('No plays found in the reporting window.');

const quads = [...firstQuads.items];
for (let offset = 2; offset <= firstQuads.meta.totalPages; offset++) {
  quads.push(...(await quadPage(offset)).items);
}
if (new Set(quads.map(({ chartHash }) => chartHash)).size !== firstQuads.meta.total ||
  quads.length !== firstQuads.meta.total) {
  throw new Error('Arrow Cloud returned incomplete or duplicate Quad records.');
}

const chartCounts = countBy(plays, ({ hash }) => hash);
const dayCounts = countBy(plays, ({ day }) => day);
const monthCounts = countBy(plays, ({ day }) => day.slice(0, 7));
const monthCursor = new Date(`${startDay.slice(0, 7)}-01T00:00:00Z`);
const months = [];
while (monthCursor.toISOString().slice(0, 10) < endDay) {
  const month = monthCursor.toISOString().slice(0, 7);
  months.push({ month, count: monthCounts.get(month) ?? 0 });
  monthCursor.setUTCMonth(monthCursor.getUTCMonth() + 1);
}
const [busiestDay, busiestDayCount] = [...dayCounts].sort((a, b) => b[1] - a[1])[0];
const namedCharts = new Map(plays.filter((play) => play.title).map((play) => [play.hash, play]));
const favorites = [...chartCounts].filter(([hash]) => namedCharts.has(hash))
  .sort((a, b) => b[1] - a[1] || namedCharts.get(a[0]).title.localeCompare(namedCharts.get(b[0]).title))
  .slice(0, 5)
  .map(([hash, count]) => ({ ...scoreCard(namedCharts.get(hash), 'ITG'), count }));

let currentStreak = 0;
let streak = { days: 0 };
let previousDay = -Infinity;
for (const day of dayCounts.keys()) {
  const ordinal = Date.parse(day) / 86400000;
  currentStreak = ordinal === previousDay + 1 ? currentStreak + 1 : 1;
  if (currentStreak > streak.days) {
    streak = { days: currentStreak, start: new Date((ordinal - currentStreak + 1) * 86400000).toISOString().slice(0, 10), end: day };
  }
  previousDay = ordinal;
}

const highlights = {};
for (const mode of modeNames) {
  const clears = plays.filter((play) => isScoredClear(play.scores[mode]));
  const comparable = clears.filter((play) => play.title && play.scores[mode].rate === 1 &&
    play.disabledWindows === 'None');
  const byChart = new Map();
  for (const play of comparable) {
    if (!byChart.has(play.hash)) byChart.set(play.hash, []);
    byChart.get(play.hash).push(play);
  }
  const gains = [...byChart.values()].filter((attempts) => attempts.length >= 5).map((attempts) => {
    const [opening, ...later] = attempts;
    const best = later.reduce((top, play) => play.scores[mode].score > top.scores[mode].score ? play : top);
    return {
      opening: scoreCard(opening, mode), best: scoreCard(best, mode),
      gain: Math.round((best.scores[mode].score - opening.scores[mode].score) * 100) / 100,
      count: attempts.length,
    };
  }).filter(({ gain }) => gain > 0).sort((a, b) => b.gain - a.gain || b.best.score - a.best.score);
  const hardest = clears.filter(({ meter }) => meter !== null)
    .sort((a, b) => b.meter - a.meter || b.scores[mode].score - a.scores[mode].score)[0];
  highlights[mode] = { gain: gains[0] ?? null, hardest: hardest ? scoreCard(hardest, mode) : null };
}

const byLevel = new Map();
for (const play of plays) {
  if (!byLevel.has(play.meter)) byLevel.set(play.meter, []);
  byLevel.get(play.meter).push(play);
}
const levels = Array.from(byLevel, ([meter, attempts]) => {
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
      .slice(0, 5).map((play) => scoreCard(play, mode));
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

const recap = {
  startDay, endDay, timeZone,
  player: { alias: user.alias, id: playerId, image: user.profileImageUrl },
  totalPlays: plays.length, stepsHit: plays.reduce((sum, { stepsHit }) => sum + stepsHit, 0), charts: chartCounts.size,
  quads: quads.filter(({ achievedAt }) => inPeriod(dayOf(achievedAt))).length, activeDays: dayCounts.size,
  months, busiestDay, busiestDayCount, streak, favorites, highlights, levels,
  firstPlay: scoreCard(plays[0], 'ITG'),
  trophies: user.trophies.filter(({ createdAt }) => inPeriod(dayOf(createdAt)))
    .map(({ name, description, imageUrl, createdAt }) => ({ name, description, imageUrl, day: dayOf(createdAt) })),
};
await writeFile(new URL('../dist/data.js', import.meta.url), `export default ${JSON.stringify(recap, null, 2)};\n`);
console.log(`${recap.player.alias}: ${recap.totalPlays} plays, ${recap.charts} charts, ${recap.stepsHit} steps, ${recap.quads} Quads on ${recap.activeDays} active days, ${startDay} to ${endDay}.`);
if (all.length === plays.length) {
  console.log(`Profile totals: ${user.stats.totalPlays} plays, ${user.stats.chartsPlayed} charts, ${user.stats.stepsHit} steps, ${user.stats.quads} Quads.`);
}
