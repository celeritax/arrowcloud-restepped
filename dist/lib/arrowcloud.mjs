export const api = 'https://api.arrowcloud.dance';
export const defaultPlayerId = '63d99d5c-2ea2-4c15-bfef-67f224c7f3d5';
export const isPlayerId = (id) => typeof id === 'string' &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
export const delay = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

export class ArrowCloudError extends Error {
  constructor(response, path) {
    super(`Arrow Cloud returned HTTP ${response.status} for ${path}`);
    this.status = response.status;
    this.retryAfter = Number(response.headers.get('Retry-After')) || 0;
  }
}

export async function request(path, params = {}, { signal, attempts = 3 } = {}) {
  const url = new URL(path, api);
  url.search = new URLSearchParams(params);
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      const timeout = AbortSignal.timeout(25000);
      const response = await fetch(url, { signal: signal ? AbortSignal.any([signal, timeout]) : timeout });
      if (!response.ok) throw new ArrowCloudError(response, url.pathname);
      return await response.json();
    } catch (error) {
      const retryable = !error.status || error.status === 408 || error.status === 429 || error.status >= 500;
      if (attempt === attempts || signal?.aborted || !retryable) throw error;
      await delay(Math.max(1000 * attempt, error.retryAfter ? error.retryAfter * 1000 : 0));
    }
  }
}
