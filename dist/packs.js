import { $, bindScoringControls, link, node, number, percent, playUrl } from './recap-ui.js';

const dates = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeZone: 'Europe/Stockholm' });
const graphDates = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const compactNumber = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });
const date = (value) => dates.format(new Date(value));
const points = (value) => number.format(Math.floor(value));
const packUrl = ({ packId }) => `https://arrowcloud.dance/pack/${packId}`;
const divisionTitle = ({ name, difficulty }) => `${name} · ${difficulty}`;

function summary(label, value, board, caption) {
  const card = node('article', 'panel pack-highlight');
  card.append(node('h3', 'eyebrow', label), node('strong', 'pack-highlight-value', value));
  if (board) card.append(link(divisionTitle(board), packUrl(board), 'tech-chart-link'));
  if (caption) card.append(node('p', 'muted', caption));
  return card;
}

function renderHighlights(boards, mode) {
  const scored = (board) => board.scoring[mode];
  const mostPlayed = boards[0];
  const ranked = boards.filter((board) => scored(board).current);
  const best = ranked.sort((a, b) => scored(a).current.rank - scored(b).current.rank ||
    scored(b).current.participants - scored(a).current.participants)[0];
  const biggest = [...boards].sort((a, b) => scored(b).pointsGained - scored(a).pointsGained)[0];
  const climbing = boards.filter((board) => scored(board).estimatedPlacesGained > 0);
  const climb = climbing.sort((a, b) => scored(b).estimatedPlacesGained - scored(a).estimatedPlacesGained)[0];
  const cards = [];
  if (mostPlayed) cards.push(summary('Most played division', `${number.format(scored(mostPlayed).plays)} plays`, mostPlayed,
    `${scored(mostPlayed).charts} distinct charts`));
  if (best) {
    const { rank, participants, asOf } = scored(best).current;
    cards.push(summary('Best published rank', `#${rank}`, best, `Of ${number.format(participants)} players · ${date(asOf)}`));
  }
  if (biggest && scored(biggest).pointsGained > 0) cards.push(summary('Biggest pack-point gain',
    `+${points(scored(biggest).pointsGained)} pts`, biggest, 'From opening points to end of recap'));
  if (climb) cards.push(summary('Largest estimated climb', `+${number.format(scored(climb).estimatedPlacesGained)} places`, climb,
    'Compared with the same published field'));
  $('#pack-highlights').replaceChildren(...cards);
}

function checkpoints({ first, history, end }) {
  const all = [first, ...history, end];
  return all.filter((entry, index) => {
    const previous = all[index - 1];
    return !previous || entry.day !== previous.day || entry.points !== previous.points;
  });
}

function drawPointsChart(canvas, series) {
  const width = Math.round(canvas.clientWidth);
  const height = Math.round(canvas.clientHeight);
  if (!width || !height) return;
  const dpi = window.devicePixelRatio || 1;
  canvas.width = width * dpi;
  canvas.height = height * dpi;
  const ctx = canvas.getContext('2d');
  ctx.scale(dpi, dpi);
  const plot = { left: 49, right: width - 18, top: 16, bottom: height - 33 };
  const peak = Math.max(series.at(-1).points, 100);
  const max = Math.ceil(peak / 100) * 100;
  const start = Date.parse(series[0].day);
  const end = Date.parse(series.at(-1).day);
  const x = (entry) => end === start ? (plot.left + plot.right) / 2
    : plot.left + (Date.parse(entry.day) - start) / (end - start) * (plot.right - plot.left);
  const y = (value) => plot.bottom - value / max * (plot.bottom - plot.top);

  ctx.font = '12px "IBM Plex Mono", Consolas, monospace';
  ctx.fillStyle = '#beb5ab';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.strokeStyle = '#454039';
  for (let tick = 0; tick <= 4; tick++) {
    const value = max * tick / 4;
    const vertical = y(value);
    ctx.beginPath();
    ctx.moveTo(plot.left, vertical);
    ctx.lineTo(plot.right, vertical);
    ctx.stroke();
    ctx.fillText(compactNumber.format(value), plot.left - 8, vertical);
  }
  ctx.textBaseline = 'top';
  if (start === end) {
    ctx.textAlign = 'center';
    ctx.fillText(graphDates.format(start), x(series[0]), height - 22);
  } else {
    ctx.textAlign = 'left';
    ctx.fillText(graphDates.format(start), plot.left, height - 22);
    ctx.textAlign = 'right';
    ctx.fillText(graphDates.format(end), plot.right, height - 22);
  }

  const first = series[0];
  const last = series.at(-1);
  ctx.beginPath();
  ctx.moveTo(x(first), y(first.points));
  for (let index = 1; index < series.length; index++) {
    const entry = series[index];
    ctx.lineTo(x(entry), y(series[index - 1].points));
    ctx.lineTo(x(entry), y(entry.points));
  }
  ctx.strokeStyle = '#d9f864';
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.fillStyle = '#d9f864';
  ctx.beginPath();
  ctx.arc(x(last), y(last.points), 4, 0, Math.PI * 2);
  ctx.fill();
}

function historyTable(series, showRanks) {
  const details = node('details', 'pack-history');
  details.append(node('summary', '', `Score checkpoints (${series.length})`));
  const table = node('table', 'pack-history-table');
  const head = node('thead');
  const labels = ['Date', 'Pack points', 'Charts scored'];
  if (showRanks) labels.push('Est. rank vs field');
  const heading = node('tr');
  for (const label of labels) {
    const th = node('th', '', label);
    th.scope = 'col';
    heading.append(th);
  }
  head.append(heading);
  const body = node('tbody');
  for (const entry of series) {
    const row = node('tr');
    const dateCell = node('th', '', date(entry.day));
    dateCell.scope = 'row';
    row.append(dateCell, node('td', '', points(entry.points)), node('td', '', number.format(entry.charts)));
    if (showRanks) row.append(node('td', '', `#${entry.rank}`));
    body.append(row);
  }
  table.append(head, body);
  const wrapper = node('div', 'pack-table-wrap');
  wrapper.append(table);
  details.append(wrapper);
  return details;
}

function fact(label, value) {
  const element = node('div');
  element.append(node('dt', '', label), node('dd', '', value));
  return element;
}

function renderDivision(board, mode) {
  const score = board.scoring[mode];
  const detail = $('#pack-detail');
  const title = node('h4', 'pack-division-title', divisionTitle(board));
  detail.replaceChildren(title, link('Open Arrow Cloud leaderboard', packUrl(board), 'level-jump'));
  const facts = node('dl', 'pack-facts');
  facts.append(fact('Ranked plays', number.format(score.plays)),
    fact('Charts played', `${score.charts} of ${board.availableCharts}`),
    fact('Pack points', `${points(score.first.points)} to ${points(score.end.points)}`));
  if (score.current) {
    facts.append(fact('Published rank', `#${score.current.rank} of ${score.current.participants}`));
  }
  detail.append(facts);
  if (score.current) detail.append(node('p', 'muted pack-source-date',
    `Standings published ${date(score.current.asOf)} · ${points(score.current.points)} pts`));

  const timeline = checkpoints(score);
  const graph = node('div', 'pack-graph');
  graph.append(node('h5', 'pack-graph-title', `${mode} pack points over time`));
  const canvas = node('canvas', 'pack-chart');
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', `Pack points grew from ${points(score.first.points)} to ${points(score.end.points)} from ${date(score.first.day)} to ${date(score.end.day)}. Exact checkpoints follow below.`);
  graph.append(canvas);
  const showRanks = score.end.rank !== null;
  if (showRanks) {
    graph.append(node('p', 'muted', `Estimated rank against the same published field moved from #${score.first.rank} to #${score.end.rank}.`));
  }
  if (!score.matchesSnapshot) {
    graph.append(node('p', 'muted', 'Pack points are reconstructed from published chart scores. The current leaderboard uses pack eligibility rules.'));
  }
  graph.append(historyTable(timeline, showRanks));
  detail.append(graph);
  if (score.mostImproved) {
    const improvement = score.mostImproved;
    const card = node('div', 'pack-best-chart');
    card.append(node('h5', 'eyebrow', 'Biggest chart points gain on a replay'),
      link(improvement.title ?? 'Untitled chart', playUrl(improvement), 'tech-chart-link'),
      node('p', 'muted', `${percent(improvement.fromScore)} to ${percent(improvement.score)} · +${points(improvement.points)} pack pts · ${date(improvement.day)}`));
    detail.append(card);
  }
  return { canvas, timeline };
}

export function renderPackSection({ boards }) {
  const select = $('#pack-division');
  let mode;
  let observer;
  function showSelectedBoard() {
    observer?.disconnect();
    const board = boards.find(({ key }) => key === select.value);
    if (!board) return;
    const { canvas, timeline } = renderDivision(board, mode);
    drawPointsChart(canvas, timeline);
    observer = new ResizeObserver(() => drawPointsChart(canvas, timeline));
    observer.observe(canvas);
  }
  select.addEventListener('change', showSelectedBoard);
  bindScoringControls('#pack-scoring', (selection) => {
    mode = selection;
    const previous = select.value;
    const active = boards.filter((board) => board.scoring[mode]).sort((a, b) =>
      b.scoring[mode].plays - a.scoring[mode].plays || a.name.localeCompare(b.name));
    renderHighlights(active, mode);
    const packCount = new Set(active.map(({ packId }) => packId)).size;
    $('#pack-coverage').textContent = `${active.length} ${active.length === 1 ? 'division' : 'divisions'} across ${packCount} leaderboard ${packCount === 1 ? 'pack' : 'packs'}`;
    select.replaceChildren(...active.map((board) => {
      const option = node('option', '', divisionTitle(board));
      option.value = board.key;
      return option;
    }));
    select.disabled = !active.length;
    if (!active.length) {
      observer?.disconnect();
      $('#pack-detail').replaceChildren(node('p', 'muted', `No ranked ${mode} pack plays in this recap.`));
      return;
    }
    if (active.some(({ key }) => key === previous)) select.value = previous;
    showSelectedBoard();
  });
}
