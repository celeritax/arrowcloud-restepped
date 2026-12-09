import { writeFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';

const year = 2026;
const timeZone = 'Europe/Stockholm';
const playerId = '63d99d5c-2ea2-4c15-bfef-67f224c7f3d5';
const localDay = new Intl.DateTimeFormat('sv-SE', {
  year: 'numeric', month: '2-digit', day: '2-digit', timeZone,
});
const dayOf = (date) => localDay.format(new Date(date));
const modeNames = ['ITG', 'EX', 'HardEX'];
const api = 'https://api.arrowcloud.dance';

async function page(number) {
  const url = new URL(`/user/${playerId}`, api);
  url.search = new URLSearchParams({
    page: number, limit: 100, includeUnknown: true, orderBy: 'date', orderDirection: 'desc',
  });
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(25000) });
      if (!response.ok) throw new Error(`Arrow Cloud returned HTTP ${response.status} for page ${number}`);
      return await response.json();
    } catch (error) {
      if (attempt === 2) throw error;
      await delay(1200 * (attempt + 1));
    }
  }
}

function compact(play) {
  const { chart, playId, createdAt, disabledWindows } = play;
  const scores = Object.fromEntries(play.leaderboards
    .filter((entry) => modeNames.includes(entry.leaderboard) && entry.data?.score != null && entry.data.score !== '')
    .map(({ leaderboard, data }) => [
      leaderboard, { score: Number(data.score), rate: Number(data.musicRate), grade: data.grade },
    ]));
  return {
    id: playId, time: createdAt, day: dayOf(createdAt), scores, disabledWindows,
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

const first = await page(1);
const { user, recentPlaysMeta, asOf } = first;
if (!asOf || user.id !== playerId) throw new Error('Unexpected profile response');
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

const plays = all.filter((play) => play.day.startsWith(`${year}-`) && Date.parse(play.time) <= Date.parse(asOf));
plays.sort((a, b) => Date.parse(a.time) - Date.parse(b.time) || a.id - b.id);
const official = user.stats.years[String(year)];
if (!official || !plays.length || official.totalPlays !== plays.length) {
  throw new Error('The downloaded plays do not match the profile’s published year total.');
}

const chartCounts = countBy(plays, ({ hash }) => hash);
const dayCounts = countBy(plays, ({ day }) => day);
const monthCounts = countBy(plays, ({ day }) => day.slice(0, 7));
const months = Array.from({ length: 12 }, (_, index) => monthCounts.get(`${year}-${String(index + 1).padStart(2, '0')}`) ?? 0);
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
  const comparable = plays.filter((play) => play.title && play.scores[mode]?.rate === 1 &&
    play.disabledWindows === 'None' && play.scores[mode].grade !== 'F' && Number.isFinite(play.scores[mode].score));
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
  const hardest = comparable.filter(({ meter }) => meter !== null)
    .sort((a, b) => b.meter - a.meter || b.scores[mode].score - a.scores[mode].score)[0];
  highlights[mode] = { gain: gains[0] ?? null, hardest: hardest ? scoreCard(hardest, mode) : null };
}

const recap = {
  year, asOf, through: dayOf(asOf), timeZone,
  player: { alias: user.alias, id: playerId, image: user.profileImageUrl },
  totalPlays: plays.length, stepsHit: official.stepsHit, charts: official.chartsPlayed,
  quads: official.quads, activeDays: dayCounts.size,
  months, busiestDay, busiestDayCount, streak, favorites, highlights,
  firstPlay: scoreCard(plays[0], 'ITG'),
  trophies: user.trophies.filter(({ createdAt }) => dayOf(createdAt).startsWith(`${year}-`))
    .map(({ name, description, imageUrl, createdAt }) => ({ name, description, imageUrl, day: dayOf(createdAt) })),
};
await writeFile(new URL('../dist/data.js', import.meta.url), `export default ${JSON.stringify(recap, null, 2)};\n`);
console.log(`${recap.player.alias}: ${recap.totalPlays} plays, ${recap.charts} charts, ${recap.stepsHit} steps. ${recap.activeDays} active days. Snapshot through ${recap.through}.`);
