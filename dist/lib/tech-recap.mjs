import { buildDifficultyLevels } from './difficulty-recap.mjs';
import { isScoredClear, modeNames, rankedGains, scoreCard } from './score-summary.mjs';

const techTypes = new Map([
  ['XO', 'Crossovers'],
  ['BR', 'Brackets'],
  ['FS', 'Footswitches'],
  ['SS', 'Sideswitches'],
  ['RH', 'Rhythms'],
  ['BU', 'Bursts'],
  ['BT', 'Bracket taps'],
  ['BXF', 'Bracket crossovers'],
  ['BRFS', 'Bracket footswitches'],
  ['JU', 'Jumps'],
  ['SJ', 'Stepjumps'],
  ['SW', 'Swing rhythms'],
  ['FL', 'Flams'],
  ['DS', 'Doublesteps'],
  ['JA', 'Jacks'],
  ['KS', 'Kickswitches'],
  ['XMOD', 'No CMOD'],
  ['RO', 'Rolls'],
  ['STR', 'Stamina'],
  ['HS', 'Holdswitches'],
  ['BRSS', 'Bracket sideswitches'],
  ['GA', 'Gallops'],
  ['JUFS', 'Jump footswitches'],
  ['MI', 'Mines'],
  ['SC', 'Scoobies'],
  ['XOJU', 'Crossover jumps'],
]);

const techAliases = new Map([
  ['BFX', 'BXF'],
  ['MINES', 'MI'],
  ['ROLLS', 'RO'],
]);

const isNoTechBadge = (description) =>
  !description?.trim() || /(?<![\p{L}\p{N}])no[\s_-]*tech(?![\p{L}\p{N}])/iu.test(description);

export function parseTechTags(description) {
  if (isNoTechBadge(description)) return [];
  const tags = new Set();
  const badge = description.normalize('NFKC')
    .replace(/(?<![\p{L}\p{N}])no[\s_-]*cmod(?![\p{L}\p{N}])/giu, 'XMOD')
    .replace(/(?<![\p{L}\p{N}])bx[+\-−–—]f(?![\p{L}\p{N}])/giu, 'BXF');
  const tokens = badge.matchAll(/(?<![\p{L}\p{N}])([a-z]+)(?![\p{L}\p{N}])(?:[ \t]*([+\-−–—]+))?/giu);
  for (const [, token, modifiers = ''] of tokens) {
    const upper = token.toUpperCase();
    const code = techAliases.get(upper) ?? upper;
    if (techTypes.has(code) && !/[\-−–—]/u.test(modifiers)) tags.add(code);
  }
  return [...techTypes.keys()].filter((code) => tags.has(code));
}

function rankPlayedCharts(plays, tagsByChart, limit = 5) {
  const charts = new Map();
  for (const play of plays) {
    const entry = charts.get(play.hash);
    charts.set(play.hash, { play, count: (entry?.count ?? 0) + 1 });
  }
  return [...charts.values()]
    .sort((a, b) => b.count - a.count || (a.play.title ?? a.play.hash).localeCompare(b.play.title ?? b.play.hash))
    .slice(0, limit)
    .map(({ play, count }) => ({ ...scoreCard(play), count, tags: tagsByChart.get(play.hash) }));
}

function rankClearedCharts(plays, mode, tagsByChart, limit = 5) {
  const clears = plays.filter((play) => isScoredClear(play.scores[mode]))
    .sort((a, b) => b.scores[mode].score - a.scores[mode].score || (b.meter ?? 0) - (a.meter ?? 0));
  const seen = new Set();
  const ranked = [];
  for (const play of clears) {
    if (seen.has(play.hash)) continue;
    seen.add(play.hash);
    ranked.push({ ...scoreCard(play, mode), tags: tagsByChart.get(play.hash) });
    if (ranked.length === limit) break;
  }
  return ranked;
}

export function buildTechRecap(plays, descriptions) {
  const tagsByChart = new Map([...descriptions].map(([hash, description]) => [hash, parseTechTags(description)]));
  const noTechCharts = new Set([...descriptions].filter(([, description]) => isNoTechBadge(description))
    .map(([hash]) => hash));
  const tagsOf = ({ hash }) => tagsByChart.get(hash);
  const single = plays.filter((play) => tagsOf(play).length === 1);
  const multi = plays.filter((play) => tagsOf(play).length > 1);
  const untagged = plays.filter(({ hash }) => noTechCharts.has(hash));
  const combos = new Map();
  for (const play of multi) {
    const tags = tagsOf(play);
    const key = tags.join(' ');
    if (!combos.has(key)) combos.set(key, { tags, plays: 0, charts: new Set() });
    const combo = combos.get(key);
    combo.plays++;
    combo.charts.add(play.hash);
  }
  const combinations = [...combos.values()]
    .sort((a, b) => b.plays - a.plays || b.charts.size - a.charts.size || a.tags.join(' ').localeCompare(b.tags.join(' ')))
    .slice(0, 5)
    .map(({ tags, plays, charts }) => ({ tags, plays, charts: charts.size }));
  const gains = Object.fromEntries(modeNames.map((mode) => [mode, rankedGains(plays, mode, 2)]));
  const breakdown = [...techTypes, ['none', 'No tech']].map(([code, name]) => {
    const matching = code === 'none' ? untagged : plays.filter((play) => tagsOf(play).includes(code));
    const matchesGain = ({ best }) => code === 'none' ? noTechCharts.has(best.hash) : tagsOf(best).includes(code);
    const scoring = Object.fromEntries(modeNames.map((mode) => [mode, {
      clears: matching.filter((play) => isScoredClear(play.scores[mode])).length,
      best: rankClearedCharts(matching, mode, tagsByChart, 1)[0] ?? null,
      gain: gains[mode].find(matchesGain) ?? null,
    }]));
    return {
      code, name, plays: matching.length, charts: new Set(matching.map(({ hash }) => hash)).size,
      stepsHit: matching.reduce((sum, play) => sum + play.stepsHit, 0),
      favorite: rankPlayedCharts(matching, tagsByChart, 1)[0] ?? null, scoring,
      levels: buildDifficultyLevels(matching, tagsByChart).filter(({ stepsHit }) => stepsHit > 0),
    };
  });
  const mostPlayedType = breakdown.filter(({ code, plays }) => code !== 'none' && plays > 0)
    .sort((a, b) => b.plays - a.plays || b.charts - a.charts || a.name.localeCompare(b.name))[0];
  const scoring = Object.fromEntries(modeNames.map((mode) => {
    const gain = gains[mode].find(({ best }) => tagsOf(best).length);
    return [mode, {
      topMulti: rankClearedCharts(multi, mode, tagsByChart),
      gain: gain ? { ...gain, tags: tagsOf(gain.best) } : null,
    }];
  }));
  return {
    mostPlayedType: mostPlayedType?.code ?? null,
    categories: { single: rankPlayedCharts(single, tagsByChart), multi: rankPlayedCharts(multi, tagsByChart), none: rankPlayedCharts(untagged, tagsByChart) },
    combinations,
    unclassifiedPlays: plays.length - single.length - multi.length - untagged.length,
    scoring, breakdown,
  };
}
