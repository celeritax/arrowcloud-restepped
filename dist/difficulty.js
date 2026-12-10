import { chartMeta, link, node, number, percent, playUrl, speed } from './recap-ui.js';

const shortDate = new Intl.DateTimeFormat('en-GB', { month: 'short', day: 'numeric', timeZone: 'UTC' });
export const levelLabel = (meter) => meter == null ? 'Unrated' : `Level ${meter}`;
export const levelId = (meter, prefix = 'level') => `${prefix}-${meter ?? 'unrated'}`;

function renderLevelDetails(content, mode, { clearedCharts, topClears }, detailHeading, renderTags) {
  const clears = clearedCharts === 1 ? '1 chart cleared' : `${number.format(clearedCharts)} charts cleared`;
  content.replaceChildren(node(detailHeading, 'level-detail-title', clears));
  if (!topClears.length) {
    content.append(node('p', 'muted', `No ${mode} clear scores recorded at this level.`));
    return;
  }
  const scores = node('ul', 'level-scores');
  for (const play of topClears) {
    const item = node('li');
    const score = link('', playUrl(play), 'level-score');
    score.append(node('strong', '', play.title ?? 'Untitled chart'),
      node('span', 'level-score-value', percent(play.score)));
    const meta = [chartMeta(play), speed(play), shortDate.format(new Date(play.day))].filter(Boolean);
    score.append(node('small', 'muted', meta.join(' · ')));
    if (renderTags && play.tags?.length) score.append(renderTags(play.tags));
    item.append(score);
    scores.append(item);
  }
  content.append(node('p', 'muted', `Top ${mode} clears by chart`), scores);
}

export function renderDifficultyRows(table, levels, { prefix, initiallyExpanded, detailHeading = 'h3', renderTags } = {}) {
  const body = table.tBodies[0];
  const clearsHeading = table.querySelector('[data-clears-heading]');
  body.replaceChildren();
  const views = levels.map((level) => {
    const id = levelId(level.meter, prefix);
    const row = node('tr', 'level-row');
    row.id = id;
    const heading = node('th');
    heading.scope = 'row';
    const toggle = node('button', 'level-toggle', levelLabel(level.meter));
    toggle.type = 'button';
    toggle.setAttribute('aria-controls', `${id}-details`);
    heading.append(toggle);
    const clearCount = node('td');
    row.append(heading, node('td', '', number.format(level.plays)),
      node('td', '', number.format(level.charts)), clearCount, node('td', '', number.format(level.stepsHit)));

    const details = node('tr', 'level-details');
    details.id = `${id}-details`;
    const cell = node('td');
    cell.colSpan = 5;
    const content = node('div', 'level-details-content');
    cell.append(content);
    details.append(cell);

    const setExpanded = (expanded) => {
      toggle.setAttribute('aria-expanded', String(expanded));
      details.hidden = !expanded;
    };
    setExpanded(level.meter === initiallyExpanded);
    toggle.addEventListener('click', () => setExpanded(details.hidden));
    body.append(row, details);
    return { level, clearCount, content };
  });
  return (mode) => {
    clearsHeading.textContent = `${mode} clears`;
    for (const { level, clearCount, content } of views) {
      const scores = level.scoring[mode];
      clearCount.textContent = number.format(scores.clears);
      renderLevelDetails(content, mode, scores, detailHeading, renderTags);
    }
  };
}
