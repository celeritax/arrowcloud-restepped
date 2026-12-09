import { $, node } from './recap-ui.js';
import { request } from './lib/arrowcloud.mjs';
import { inPeriod } from './lib/recap-data.mjs';
import { chartCacheMaxAge, collectChartDescriptions } from './lib/chart-metadata.mjs';
import { buildTechRecap } from './lib/tech-recap.mjs';
import { buildPackRecap } from './lib/pack-recap.mjs';
import { renderTechSection } from './tech.js';
import { renderPackSection } from './packs.js';

const chartCacheKey = 'arrowcloud-wrapped:charts:v1';

async function loadTech(plays, report) {
  let descriptions = new Map();
  let capturedAt = Date.now();
  try {
    const saved = JSON.parse(sessionStorage.getItem(chartCacheKey));
    if (saved && Date.now() - saved.capturedAt < chartCacheMaxAge) {
      descriptions = new Map(saved.descriptions);
      capturedAt = saved.capturedAt;
    }
  } catch {
    // Chart statistics can still load when browser storage is unavailable.
  }
  const hashes = [...new Set(plays.map(({ hash }) => hash))];
  await collectChartDescriptions(hashes, descriptions, (completed, total) => {
    report(`Reading chart badges · ${completed} of ${total}`);
    if (completed % 120 === 0 || completed === total) {
      try {
        sessionStorage.setItem(chartCacheKey, JSON.stringify({ capturedAt, descriptions: [...descriptions] }));
      } catch {
        // Continue with the in-memory chart metadata.
      }
    }
  });
  return buildTechRecap(plays, descriptions);
}

function deferSection(sectionId, containerId, label, load, render) {
  const controls = $(`#${containerId}-scoring`);
  const content = $(`#${containerId}-content`);
  const placeholder = $(`#${containerId}-load`);
  controls.hidden = true;
  content.hidden = true;
  placeholder.hidden = false;
  placeholder.className = 'panel recap-load';
  const status = node('p', 'muted', `Preparing ${label}…`);
  status.setAttribute('role', 'status');
  placeholder.append(status);

  async function start() {
    status.textContent = `Preparing ${label}…`;
    placeholder.replaceChildren(status);
    try {
      const data = await load((message) => { status.textContent = message; });
      placeholder.hidden = true;
      controls.hidden = false;
      content.hidden = false;
      render(data);
    } catch {
      controls.hidden = true;
      content.hidden = true;
      placeholder.hidden = false;
      status.textContent = `Couldn’t load ${label} from Arrow Cloud.`;
      const retry = node('button', 'share-button', 'Retry');
      retry.type = 'button';
      retry.addEventListener('click', start, { once: true });
      placeholder.append(retry);
    }
  }

  const observer = new IntersectionObserver((entries) => {
    if (!entries.some(({ isIntersecting }) => isIntersecting)) return;
    observer.disconnect();
    start();
  }, { rootMargin: '320px' });
  observer.observe($(`#${sectionId}`));
}

export function loadPlayerSections({ recap, plays, all }) {
  deferSection('tech', 'tech', 'chart tech', (report) => loadTech(plays, report), renderTechSection);
  deferSection('packs', 'pack', 'pack leaderboards',
    () => buildPackRecap(request, all, inPeriod, recap.player.id), renderPackSection);
}
