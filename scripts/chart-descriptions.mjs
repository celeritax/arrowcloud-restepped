import { readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chartCacheMaxAge, collectChartDescriptions } from '../dist/lib/chart-metadata.mjs';

const cachePath = join(tmpdir(), 'arrowcloud-wrapped-chart-descriptions-2026.json');
export async function getChartDescriptions(hashes) {
  let descriptions = new Map();
  let capturedAt = Date.now();
  try {
    const saved = JSON.parse(await readFile(cachePath, 'utf8'));
    if (Date.now() - saved.capturedAt < chartCacheMaxAge) {
      descriptions = new Map(saved.descriptions);
      capturedAt = saved.capturedAt;
    }
  } catch (error) {
    if (error.code !== 'ENOENT') console.warn('Chart description cache could not be read. Fetching fresh metadata.');
  }
  const before = descriptions.size;
  await collectChartDescriptions(hashes, descriptions, (completed, total) => {
    if (completed % 120 === 0 || completed === total) {
      console.log(`Checked ${completed} of ${total} chart descriptions.`);
    }
  });
  if (descriptions.size !== before) {
    await writeFile(cachePath, JSON.stringify({ capturedAt, descriptions: [...descriptions] }));
  }
  return descriptions;
}
