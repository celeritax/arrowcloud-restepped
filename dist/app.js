import { $, bindScoringControls, chartMeta, chartUrl, defaultMode, image, link, node, number, percent, playUrl, speed } from './recap-ui.js';
import { renderTechSection } from './tech.js';
import { renderPackSection } from './packs.js';
import { setupPlayerSearch } from './player-search.js';
import { loadPlayerSections } from './player-recap.js';
import { defaultPlayerId, isPlayerId } from './lib/arrowcloud.mjs';
import { difficultyBucket, loadRecapData } from './lib/recap-data.mjs';

const shortDate = new Intl.DateTimeFormat('en-GB', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const monthName = new Intl.DateTimeFormat('en', { month: 'long', timeZone: 'UTC' });
const monthYear = new Intl.DateTimeFormat('en', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const dateWithYear = new Intl.DateTimeFormat('en-GB', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const fullDate = new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeZone: 'UTC' });
const levelLabel = (meter) => meter == null ? 'Unrated' : `Level ${meter}`;
const levelId = (meter) => `level-${meter ?? 'unrated'}`;

function fitScoreboard(scoreboard) {
  const values = scoreboard.querySelectorAll('.total-value');
  function fit() {
    for (const value of values) {
      value.style.fontSize = '';
      const available = value.clientWidth;
      const needed = value.firstElementChild.getBoundingClientRect().width;
      if (available > 1 && needed > available - 1) {
        const preferred = parseFloat(getComputedStyle(value).fontSize);
        value.style.fontSize = `${preferred * (available - 1) / needed}px`;
      }
    }
  }
  let lastWidth = scoreboard.clientWidth;
  const observer = new ResizeObserver(() => {
    const width = scoreboard.clientWidth;
    if (width === lastWidth) return;
    lastWidth = width;
    fit();
  });
  fit();
  observer.observe(scoreboard);
  document.fonts.ready.then(fit);
}

function renderRecap(recap, playerData) {
  const dateRange = [recap.startDay, recap.endDay].map((day) => dateWithYear.format(new Date(day))).join(' – ');
  const visibleLevels = recap.levels.filter(({ stepsHit }) => stepsHit > 0);

  $('#alias').textContent = recap.player.alias;
  $('#player-link').href = `https://arrowcloud.dance/user/${recap.player.id}`;
  $('#player-avatar').textContent = Array.from(recap.player.alias)[0] ?? '?';
  if (recap.player.image) $('#player-avatar').append(image(recap.player.image));
  $('#date-range').textContent = dateRange.toUpperCase();
  $('#reporting-window').textContent =
    `The window starts at midnight on ${fullDate.format(new Date(recap.startDay))} and ends at midnight on ${fullDate.format(new Date(recap.endDay))}, Stockholm time.`;

  const totals = [
    ['Plays logged', recap.totalPlays, 'Every submitted attempt'],
    ['Steps hit', recap.stepsHit, 'From recorded ITG judgments'],
    ['Unique charts', recap.charts, 'Across all difficulty levels'],
    ['Active days', recap.activeDays, 'With a score submission'],
  ];
  const scoreboard = $('#totals');
  for (const [label, value, description] of totals) {
    const card = node('article', 'total');
    const total = node('strong', 'total-value');
    total.append(node('span', '', number.format(value)));
    card.append(node('h3', 'total-label', label), total, node('p', 'total-caption', description));
    scoreboard.append(card);
  }
  fitScoreboard(scoreboard);

  const busiestMonth = Math.max(...recap.months.map(({ count }) => count));
  const bars = recap.months.map(({ month, count }, index) => {
    const date = new Date(`${month}-01T00:00:00Z`);
    const button = node('button', 'bar-button');
    button.type = 'button';
    button.setAttribute('aria-label', `${monthYear.format(date)}: ${number.format(count)} plays`);
    button.setAttribute('aria-pressed', 'false');
    const track = node('span', 'bar-track');
    const fill = node('span', 'bar-fill');
    fill.style.setProperty('--bar-height', `${count / busiestMonth * 100}%`);
    track.append(fill);
    const label = node('span', 'month-label', monthName.format(date).slice(0, 3));
    if (index === 0 || index === recap.months.length - 1) {
      label.append(node('small', 'month-year', `’${month.slice(2, 4)}`));
    }
    button.append(track, label);
    button.addEventListener('click', () => selectMonth(index));
    $('#monthly').append(button);
    return button;
  });

  function selectMonth(index) {
    bars.forEach((bar, current) => bar.setAttribute('aria-pressed', String(current === index)));
    const { month, count } = recap.months[index];
    const label = monthYear.format(new Date(`${month}-01T00:00:00Z`));
    $('#month-detail').textContent = `${label} · ${number.format(count)} plays`;
  }

  selectMonth(recap.months.findIndex(({ count }) => count === busiestMonth));
  const records = [
    ['Busiest day', `${number.format(recap.busiestDayCount)} plays`, fullDate.format(new Date(recap.busiestDay))],
    ['Longest streak', `${recap.streak.days} days`, `${shortDate.format(new Date(recap.streak.start))} – ${shortDate.format(new Date(recap.streak.end))}`],
  ];
  for (const [label, value, date] of records) {
    const record = node('div', 'activity-record');
    record.append(node('h3', 'eyebrow', label), node('strong', 'record-value', value), node('p', 'muted', date));
    $('#activity-facts').append(record);
  }

  function banner(chart, className) {
    const picture = node('div', className);
    if (chart.banner) picture.append(image(chart.banner));
    return picture;
  }

  const [favorite, ...otherFavorites] = recap.favorites;
  if (favorite) {
    const card = link('', chartUrl(favorite), 'favorite-feature');
    card.append(banner(favorite, 'favorite-cover'));
    const body = node('div', 'favorite-feature-body');
    const titles = node('div');
    titles.append(node('p', 'eyebrow', 'Most played'), node('h3', '', favorite.title),
      node('p', 'muted', chartMeta(favorite)));
    const plays = node('div', 'featured-plays');
    plays.append(node('strong', '', favorite.count), node('span', '', 'plays'));
    body.append(titles, plays);
    card.append(body);
    $('#top-pick').append(card);
  }
  for (const [index, chart] of otherFavorites.entries()) {
    const item = node('li');
    const anchor = link('', chartUrl(chart), 'favorite-row');
    const rowName = node('div', 'row-title');
    rowName.append(node('strong', '', chart.title), node('small', 'muted', chartMeta(chart)));
    anchor.append(node('span', 'rank', String(index + 2).padStart(2, '0')), banner(chart, 'row-cover'),
      rowName, node('span', 'row-plays', `${chart.count} plays`));
    item.append(anchor);
    $('#favorites-list').append(item);
  }
  $('#favorites-list').start = 2;

  function highlightCard(label) {
    const card = node('article', 'panel highlight-card');
    card.append(node('p', 'eyebrow', label));
    return card;
  }

  function revealLevel(hash) {
    const row = document.getElementById(hash.slice(1));
    if (!row?.classList.contains('level-row')) return;
    row.querySelector('.level-toggle[aria-expanded="false"]')?.click();
  }

  function renderHighlights(mode) {
    const { gain, hardest } = recap.highlights[mode];
    const progress = highlightCard('Biggest climb');
    if (gain) {
      progress.append(node('strong', 'highlight-number lime', `+${gain.gain.toFixed(2)} pp`),
        node('h3', '', gain.best.title));
      const scores = node('div', 'score-line');
      scores.append(link(percent(gain.opening.score), playUrl(gain.opening), 'score-link'),
        node('span', 'score-divider', 'to'), link(percent(gain.best.score), playUrl(gain.best), 'score-link'));
      progress.append(scores, node('p', 'muted', `First clear to best · ${gain.count} eligible clears`));
    } else {
      progress.append(node('p', 'muted', 'No qualifying improvement in this scoring system.'));
    }
    const peak = highlightCard('Highest-level scored clear');
    if (hardest) {
      peak.append(node('strong', 'highlight-number orange', `Level ${hardest.meter}`), node('h3', '', hardest.title ?? 'Untitled chart'),
        link(`${percent(hardest.score)} ${mode} · ${hardest.grade}`, playUrl(hardest), 'score-link'),
        node('p', 'muted', [speed(hardest), dateWithYear.format(new Date(hardest.day))].filter(Boolean).join(' · ')));
      const bucket = difficultyBucket(hardest.meter);
      if (visibleLevels.some(({ meter }) => meter === bucket)) {
        const breakdown = link(`${levelLabel(bucket)} breakdown`, `#${levelId(bucket)}`, 'level-jump');
        breakdown.addEventListener('click', () => revealLevel(breakdown.hash));
        peak.append(breakdown);
      }
    } else {
      peak.append(node('p', 'muted', 'No qualifying clear in this scoring system.'));
    }
    $('#highlight-cards').replaceChildren(progress, peak);
  }

  bindScoringControls('#highlight-scoring', renderHighlights);

  function renderLevelDetails(content, mode, { clearedCharts, topClears }) {
    const clears = clearedCharts === 1 ? '1 chart cleared' : `${number.format(clearedCharts)} charts cleared`;
    content.replaceChildren(node('h3', 'level-detail-title', clears));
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
      item.append(score);
      scores.append(item);
    }
    content.append(node('p', 'muted', `Top ${mode} clears by chart`), scores);
  }

  const defaultLevel = difficultyBucket(recap.highlights[defaultMode].hardest?.meter);
  const levelViews = [];
  for (const level of visibleLevels) {
    const id = levelId(level.meter);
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
    setExpanded(level.meter === defaultLevel);
    toggle.addEventListener('click', () => setExpanded(details.hidden));
    $('#level-rows').append(row, details);
    levelViews.push({ level, clearCount, content });
  }
  bindScoringControls('#level-scoring', (mode) => {
    $('#level-clears-heading').textContent = `${mode} clears`;
    for (const { level, clearCount, content } of levelViews) {
      const scores = level.scoring[mode];
      clearCount.textContent = number.format(scores.clears);
      renderLevelDetails(content, mode, scores);
    }
  });
  window.addEventListener('hashchange', () => revealLevel(location.hash));
  revealLevel(location.hash);
  if (playerData) loadPlayerSections(playerData);
  else {
    renderTechSection(recap.tech);
    renderPackSection(recap.packs);
  }

  const first = recap.firstPlay;
  const milestones = [
    { title: first.title ?? 'First play', label: 'First play of the recap', date: first.day, url: playUrl(first) },
    { title: `${recap.quads} Quads`, label: 'Perfect ITG charts', date: null },
  ];
  if (recap.quints > 0) {
    milestones.push({ title: `${number.format(recap.quints)} ${recap.quints === 1 ? 'Quint' : 'Quints'}`, label: 'Perfect EX charts' });
  }
  if (recap.hexes > 0) {
    milestones.push({ title: `${number.format(recap.hexes)} ${recap.hexes === 1 ? 'Hex' : 'Hexes'}`, label: 'Perfect amount of H.EX charts' });
  }
  for (const trophy of recap.trophies) {
    milestones.push({ title: trophy.name, label: 'Profile trophy', date: trophy.day, img: trophy.imageUrl });
  }
  for (const milestone of milestones) {
    const card = node('article', 'milestone');
    if (milestone.img) card.append(image(milestone.img, 'milestone-trophy'));
    card.append(node('p', 'eyebrow', milestone.label));
    const title = node('h3');
    title.append(milestone.url ? link(milestone.title, milestone.url) : milestone.title);
    card.append(title);
    if (milestone.date) card.append(node('p', 'muted', dateWithYear.format(new Date(milestone.date))));
    $('#milestones').append(card);
  }

  const shareButton = $('#download');
  shareButton.disabled = false;
  let hideMessage;
  function notify(message) {
    const status = $('#status');
    status.hidden = false;
    status.textContent = message;
    clearTimeout(hideMessage);
    hideMessage = setTimeout(() => { status.hidden = true; }, 3500);
  }

  async function downloadCard() {
    shareButton.disabled = true;
    try {
      await document.fonts.ready;
      const canvas = node('canvas');
      canvas.width = 1080;
      canvas.height = 1080;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#141311';
      ctx.fillRect(0, 0, 1080, 1080);
      ctx.fillStyle = '#ff633b';
      ctx.fillRect(0, 0, 1080, 26);
      ctx.strokeStyle = '#4d3025';
      ctx.lineWidth = 2;
      for (let x = 756; x < 1080; x += 42) {
        ctx.beginPath();
        ctx.moveTo(x, 26);
        ctx.lineTo(x, 405);
        ctx.stroke();
      }
      ctx.fillStyle = '#ff633b';
      ctx.beginPath();
      for (const [x, y] of [[905, 93], [1034, 223], [987, 270], [944, 226], [944, 363], [866, 363], [866, 226], [822, 270], [775, 223]]) {
        ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.fill();
      const write = (value, x, y, size, color, family = 'Inter', maximum = 960) => {
        ctx.fillStyle = color;
        ctx.font = `800 ${size}px "${family}", sans-serif`;
        ctx.fillText(value, x, y, maximum);
      };
      write('ARROWCLOUD RE-STEPPED 2026', 64, 112, 31, '#ff633b', 'IBM Plex Mono');
      write('YOUR YEAR', 62, 236, 130, '#f8f2e7', 'Barlow Condensed', 700);
      write('IN STEPS.', 62, 354, 130, '#f8f2e7', 'Barlow Condensed', 700);
      write(recap.player.alias, 64, 423, 39, '#d9f864');
      const stats = [['PLAYS', recap.totalPlays], ['STEPS HIT', recap.stepsHit], ['CHARTS', recap.charts], ['QUADS', recap.quads]];
      stats.forEach(([label, total], index) => {
        const x = 64 + (index % 2) * 484;
        const y = 475 + Math.floor(index / 2) * 188;
        ctx.fillStyle = '#24211e';
        ctx.fillRect(x, y, 468, 169);
        write(label, x + 24, y + 42, 23, '#bdb3a8', 'IBM Plex Mono');
        write(number.format(total), x + 24, y + 134, 83, '#f8f2e7', 'Barlow Condensed');
      });
      if (favorite) write(`MOST PLAYED  ·  ${favorite.title}`, 64, 936, 34, '#d9f864');
      write(dateRange.toUpperCase(), 64, 1004, 25, '#bdb3a8', 'IBM Plex Mono');
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (!blob) throw new Error('PNG export unavailable');
      const url = URL.createObjectURL(blob);
      const download = link('', url);
      const alias = recap.player.alias.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      download.download = `${alias || 'player'}-arrowcloud-re-stepped-2026.png`;
      document.body.append(download);
      download.click();
      download.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      notify('Recap card downloaded.');
    } catch {
      notify('The recap card could not be downloaded. Try again.');
    } finally {
      shareButton.disabled = false;
    }
  }

  shareButton.addEventListener('click', downloadCard);
}

function showPlayerStatus(message, { retry = false, profile } = {}) {
  const panel = $('#player-load');
  const messageNode = node('p', 'muted', message);
  messageNode.setAttribute('role', 'status');
  panel.className = 'frame panel recap-load player-load';
  panel.replaceChildren(messageNode);
  panel.hidden = false;
  if (profile) panel.append(link('View Arrow Cloud profile', `https://arrowcloud.dance/user/${profile.id}`, 'start-button'));
  if (retry) {
    const button = node('button', 'share-button', 'Retry');
    button.type = 'button';
    button.addEventListener('click', () => location.reload());
    panel.append(button);
  }
}

async function startRecap() {
  const selected = new URLSearchParams(location.search).get('player')?.toLowerCase();
  const isDefault = !selected || selected === defaultPlayerId;
  if (!isDefault && !isPlayerId(selected)) {
    showPlayerStatus('Choose a player from the search results.');
    return;
  }
  if (!isDefault) showPlayerStatus('Loading this player’s recap…');
  try {
    const playerData = isDefault ? null : await loadRecapData(selected);
    const recap = playerData?.recap ?? (await import('./data.js')).default;
    document.title = `ArrowCloud Re-Stepped 2026 · ${recap.player.alias}`;
    if (!recap.totalPlays) {
      showPlayerStatus(`${recap.player.alias} has no public plays from 9 Dec 2025 to 9 Dec 2026.`, { profile: recap.player });
      return;
    }
    $('#player-load').hidden = true;
    $('#top').hidden = false;
    $('.footer').hidden = false;
    renderRecap(recap, playerData);
    requestAnimationFrame(() => document.getElementById(location.hash.slice(1))?.scrollIntoView());
  } catch (error) {
    $('#top').hidden = true;
    $('.footer').hidden = true;
    $('#download').disabled = true;
    if (error.status === 404) showPlayerStatus('This Arrow Cloud profile is unavailable. Try another player.');
    else showPlayerStatus('Couldn’t load the player’s recap from Arrow Cloud.', { retry: true });
  }
}

setupPlayerSearch();
startRecap();
