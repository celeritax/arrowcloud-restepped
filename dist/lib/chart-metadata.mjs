import { delay, request } from './arrowcloud.mjs';

export const chartCacheMaxAge = 24 * 60 * 60 * 1000;

async function fetchDescription(hash) {
  try {
    const chart = await request(`/chart/${encodeURIComponent(hash)}`);
    if (chart.hash !== hash || (chart.description !== null && typeof chart.description !== 'string')) {
      throw new Error(`Unexpected chart metadata for ${hash}`);
    }
    return chart.description;
  } catch (error) {
    if (error.status === 404) return null;
    throw error;
  }
}

export async function collectChartDescriptions(hashes, descriptions, checkpoint = () => {}) {
  const missing = hashes.filter((hash) => !descriptions.has(hash));
  const batchSize = 8;
  for (let offset = 0; offset < missing.length; offset += batchSize) {
    const batch = missing.slice(offset, offset + batchSize);
    await Promise.all([
      ...batch.map(async (hash) => descriptions.set(hash, await fetchDescription(hash))),
      delay(800),
    ]);
    checkpoint(offset + batch.length, missing.length);
  }
  return descriptions;
}
