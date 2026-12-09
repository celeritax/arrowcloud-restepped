import { readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const cachePath = join(tmpdir(), 'arrowcloud-wrapped-chart-descriptions-2026.json');
const maxAge = 24 * 60 * 60 * 1000;

async function fetchDescription(api, hash) {
  const url = new URL(`/chart/${encodeURIComponent(hash)}`, api);
  for (let attempt = 1; attempt <= 4; attempt++) {
    let seconds = 0;
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(20000) });
      if (response.status === 404) return null;
      if (!response.ok) {
        seconds = Number(response.headers.get('Retry-After')) || 0;
        throw new Error(`Arrow Cloud returned HTTP ${response.status} for chart ${hash}`);
      }
      const chart = await response.json();
      if (chart.hash !== hash || (chart.description !== null && typeof chart.description !== 'string')) {
        throw new Error(`Unexpected chart metadata for ${hash}`);
      }
      return chart.description;
    } catch (error) {
      if (attempt === 4) throw error;
      await delay(Math.max(attempt * 1500, seconds * 1000));
    }
  }
}

export async function getChartDescriptions(api, hashes) {
  let descriptions = new Map();
  try {
    const saved = JSON.parse(await readFile(cachePath, 'utf8'));
    if (Date.now() - saved.capturedAt < maxAge) descriptions = new Map(saved.descriptions);
  } catch (error) {
    if (error.code !== 'ENOENT') console.warn('Chart description cache could not be read. Fetching fresh metadata.');
  }
  const missing = hashes.filter((hash) => !descriptions.has(hash));
  if (!missing.length) return descriptions;
  console.log(`Checking public chart descriptions for ${missing.length} charts.`);
  const capturedAt = Date.now();
  const batchSize = 8;
  for (let offset = 0; offset < missing.length; offset += batchSize) {
    const batch = missing.slice(offset, offset + batchSize);
    await Promise.all([
      ...batch.map(async (hash) => descriptions.set(hash, await fetchDescription(api, hash))),
      delay(800),
    ]);
    const completed = offset + batch.length;
    if (completed % 120 === 0 || completed === missing.length) {
      await writeFile(cachePath, JSON.stringify({ capturedAt, descriptions: [...descriptions] }));
      console.log(`Checked ${completed} of ${missing.length} chart descriptions.`);
    }
  }
  return descriptions;
}
