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

function mostPlayed(plays, tagsByChart) {
  const charts = new Map();
  for (const play of plays) {
    const entry = charts.get(play.hash);
    charts.set(play.hash, { play, count: (entry?.count ?? 0) + 1 });
  }
  const winner = [...charts.values()].sort((a, b) => b.count - a.count ||
    (a.play.title ?? a.play.hash).localeCompare(b.play.title ?? b.play.hash))[0];
  if (!winner) return null;
  return {
    ...scoreCard(winner.play), count: winner.count, tags: tagsByChart.get(winner.play.hash),
  };
}

function bestClear(plays, mode, tagsByChart) {
  const best = plays.filter((play) => isScoredClear(play.scores[mode]))
    .sort((a, b) => b.scores[mode].score - a.scores[mode].score || (b.meter ?? 0) - (a.meter ?? 0))[0];
  return best ? { ...scoreCard(best, mode), tags: tagsByChart.get(best.hash) } : null;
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
  const leadingCombo = [...combos.values()].sort((a, b) => b.plays - a.plays ||
    b.charts.size - a.charts.size || a.tags.join(' ').localeCompare(b.tags.join(' ')))[0];
  const gains = Object.fromEntries(modeNames.map((mode) => [mode, rankedGains(plays, mode, 2)]));
  const breakdown = [...techTypes, ['none', 'No tech']].map(([code, name]) => {
    const matching = code === 'none' ? untagged : plays.filter((play) => tagsOf(play).includes(code));
    const matchesGain = ({ best }) => code === 'none' ? noTechCharts.has(best.hash) : tagsOf(best).includes(code);
    const scoring = Object.fromEntries(modeNames.map((mode) => [mode, {
      clears: matching.filter((play) => isScoredClear(play.scores[mode])).length,
      best: bestClear(matching, mode, tagsByChart),
      gain: gains[mode].find(matchesGain) ?? null,
    }]));
    return {
      code, name, plays: matching.length, charts: new Set(matching.map(({ hash }) => hash)).size,
      stepsHit: matching.reduce((sum, play) => sum + play.stepsHit, 0),
      favorite: mostPlayed(matching, tagsByChart), scoring,
    };
  });
  const mostPlayedType = breakdown.filter(({ code, plays }) => code !== 'none' && plays > 0)
    .sort((a, b) => b.plays - a.plays || b.charts - a.charts || a.name.localeCompare(b.name))[0];
  const scoring = Object.fromEntries(modeNames.map((mode) => {
    const gain = gains[mode].find(({ best }) => tagsOf(best).length);
    return [mode, {
      bestMulti: bestClear(multi, mode, tagsByChart),
      gain: gain ? { ...gain, tags: tagsOf(gain.best) } : null,
    }];
  }));
  return {
    mostPlayedType: mostPlayedType?.code ?? null,
    categories: { single: mostPlayed(single, tagsByChart), multi: mostPlayed(multi, tagsByChart), none: mostPlayed(untagged, tagsByChart) },
    leadingCombo: leadingCombo ? { tags: leadingCombo.tags, plays: leadingCombo.plays, charts: leadingCombo.charts.size } : null,
    unclassifiedPlays: plays.length - single.length - multi.length - untagged.length,
    scoring, breakdown,
  };
}
