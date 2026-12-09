import { writeFile } from 'node:fs/promises';
import { defaultPlayerId, request } from '../dist/lib/arrowcloud.mjs';
import { loadRecapData, inPeriod } from '../dist/lib/recap-data.mjs';
import { buildTechRecap } from '../dist/lib/tech-recap.mjs';
import { buildPackRecap } from '../dist/lib/pack-recap.mjs';
import { getChartDescriptions } from './chart-descriptions.mjs';

const { recap, plays, all, officialStats } = await loadRecapData(defaultPlayerId);
const hashes = [...new Set(plays.map(({ hash }) => hash))];
const [descriptions, packs] = await Promise.all([
  getChartDescriptions(hashes),
  buildPackRecap(request, all, inPeriod, defaultPlayerId),
]);
recap.tech = buildTechRecap(plays, descriptions);
recap.packs = packs;
await writeFile(new URL('../dist/data.js', import.meta.url), `export default ${JSON.stringify(recap, null, 2)};\n`);
console.log(`${recap.player.alias}: ${recap.totalPlays} plays, ${recap.charts} charts, ${recap.stepsHit} steps, ${recap.quads} Quads on ${recap.activeDays} active days, ${recap.startDay} to ${recap.endDay}.`);
if (all.length === plays.length) {
  console.log(`Profile totals: ${officialStats.totalPlays} plays, ${officialStats.chartsPlayed} charts, ${officialStats.stepsHit} steps, ${officialStats.quads} Quads.`);
}
