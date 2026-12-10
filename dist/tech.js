import { $, bindScoringControls, chartMeta, chartUrl, defaultMode, image, link, node, number, percent, playUrl, speed } from './recap-ui.js';
import { renderDifficultyRows } from './difficulty.js';

function badgeList(codes, names) {
  const list = node('span', 'tech-badges');
  for (const code of codes) {
    const badge = node('span', 'tech-badge', code);
    badge.title = names.get(code);
    list.append(badge);
  }
  return list;
}

function chartName(chart, href = chartUrl(chart)) {
  return link(chart.title ?? 'Untitled chart', href, 'tech-chart-link');
}

const playCount = (count) => `${number.format(count)} ${count === 1 ? 'play' : 'plays'}`;
const chartCount = (count) => `Across ${number.format(count)} ${count === 1 ? 'chart' : 'charts'}`;
const scoreMeta = (result) => [chartMeta(result), speed(result)].filter(Boolean).join(' · ');

function appendRankings(card, ranked, render) {
  if (!ranked.length) return;
  const list = node('ol', 'tech-rankings');
  list.start = 2;
  for (const result of ranked) {
    const row = node('li');
    render(row, result);
    list.append(row);
  }
  card.append(list);
}

function rankLine(label, value) {
  const line = node('div', 'tech-rank-line');
  line.append(label, node('strong', 'tech-rank-value', value));
  return line;
}

function appendResult(card, result, mode, names, showTags) {
  if (!result) {
    card.append(node('p', 'muted', `No scored ${mode} clear for these charts.`));
    return;
  }
  card.append(node('strong', 'tech-result-value', `${percent(result.score)} ${mode}`),
    chartName(result, playUrl(result)));
  if (showTags) card.append(badgeList(result.tags, names));
  const meta = scoreMeta(result);
  if (meta) card.append(node('p', 'muted', meta));
}

function appendGain(card, gain, names, showTags) {
  if (!gain) {
    card.append(node('p', 'muted', 'No qualifying improvement in this scoring system.'));
    return;
  }
  card.append(node('strong', 'tech-result-value tech-gain', `+${gain.gain.toFixed(2)} pp`), chartName(gain.best));
  if (showTags) card.append(badgeList(gain.tags, names));
  const line = node('div', 'score-line');
  line.append(link(percent(gain.opening.score), playUrl(gain.opening), 'score-link'),
    node('span', 'score-divider', 'to'), link(percent(gain.best.score), playUrl(gain.best), 'score-link'));
  card.append(line);
}

function renderFavorite(category, [chart, ...runnersUp], names) {
  const card = node('article', 'panel tech-category');
  if (chart) {
    const cover = node('div', 'tech-cover');
    if (chart.banner) cover.append(image(chart.banner));
    card.append(cover);
  }
  const body = node('div', 'tech-category-body');
  body.append(node('h4', 'eyebrow', category));
  if (chart) {
    body.append(chartName(chart), node('strong', 'tech-play-count', playCount(chart.count)));
    if (chart.tags.length) body.append(badgeList(chart.tags, names));
    appendRankings(body, runnersUp, (row, entry) => {
      const name = chartName(entry);
      if (entry.banner) name.prepend(image(entry.banner, 'tech-rank-thumbnail'));
      row.append(rankLine(name, playCount(entry.count)));
      if (entry.tags.length) row.append(badgeList(entry.tags, names));
    });
  } else {
    body.append(node('p', 'muted', 'No plays in this category.'));
  }
  card.append(body);
  return card;
}

function renderTypeDetail(type, mode, names) {
  const detail = $('#tech-type-detail');
  const { clears, best, gain } = type.scoring[mode];
  const heading = node('h4', 'tech-type-title', type.name);
  heading.id = 'tech-type-title';
  if (type.code !== 'none') heading.append(badgeList([type.code], names));
  const stats = node('dl', 'tech-stats');
  for (const [label, value] of [['Plays', type.plays], ['Charts', type.charts], [`${mode} clears`, clears], ['Steps hit', type.stepsHit]]) {
    const stat = node('div');
    stat.append(node('dt', '', label), node('dd', '', number.format(value)));
    stats.append(stat);
  }
  detail.replaceChildren(heading, stats);
  if (!type.plays) {
    detail.append(node('p', 'muted', 'No plays with this tag during the recap.'));
    return;
  }
  const cards = node('div', 'tech-type-cards');
  const favorite = node('article', 'tech-type-card');
  favorite.append(node('h5', 'eyebrow', 'Most played'));
  if (type.favorite) {
    favorite.append(node('strong', 'tech-result-value', `${number.format(type.favorite.count)} plays`),
      chartName(type.favorite));
  }
  const result = node('article', 'tech-type-card');
  result.append(node('h5', 'eyebrow', 'Best score'));
  appendResult(result, best, mode, names, false);
  const improvement = node('article', 'tech-type-card');
  improvement.append(node('h5', 'eyebrow', 'Biggest improvement'));
  appendGain(improvement, gain, names, false);
  cards.append(favorite, result, improvement);
  detail.append(cards);
}

export function renderTechSection(tech) {
  const types = new Map(tech.breakdown.map((type) => [type.code, type]));
  const names = new Map(tech.breakdown.map(({ code, name }) => [code, name]));
  if (tech.unclassifiedPlays) {
    const coverage = $('#tech-coverage');
    coverage.textContent = `${number.format(tech.unclassifiedPlays)} plays had chart badge text outside the tracked tech and No tech groups.`;
    coverage.hidden = false;
  }
  const leader = types.get(tech.mostPlayedType);
  const leaderCard = $('#tech-leader');
  leaderCard.append(node('h3', 'eyebrow', 'Most played tech'));
  if (leader) {
    leaderCard.append(node('strong', 'tech-feature-type', leader.name),
      badgeList([leader.code], names),
      node('p', 'muted', `${number.format(leader.plays)} plays across ${number.format(leader.charts)} charts`));
  } else {
    leaderCard.append(node('p', 'muted', 'No qualifying tech tags found.'));
  }

  const categories = $('#tech-categories');
  categories.append(renderFavorite('Single tech', tech.categories.single, names),
    renderFavorite('Multi-tech', tech.categories.multi, names), renderFavorite('No tech', tech.categories.none, names));

  const combo = $('#tech-combination');
  combo.append(node('h3', 'eyebrow', 'Most played tech combination'));
  const [leadingCombo, ...otherCombinations] = tech.combinations;
  if (leadingCombo) {
    const { tags, plays, charts } = leadingCombo;
    combo.append(badgeList(tags, names), node('strong', 'tech-result-value', playCount(plays)),
      node('p', 'muted', chartCount(charts)));
    appendRankings(combo, otherCombinations, (row, entry) => {
      row.append(rankLine(badgeList(entry.tags, names), playCount(entry.plays)),
        node('p', 'muted', chartCount(entry.charts)));
    });
  } else {
    combo.append(node('p', 'muted', 'No multi-tech plays this year.'));
  }

  let activeType = leader ?? tech.breakdown[0];
  let mode = defaultMode;
  const levelPanel = $('#tech-level-table-panel');
  const levelTable = levelPanel.querySelector('table');
  const emptyLevels = $('#tech-level-empty');
  function renderTypeLevels() {
    const levels = activeType.levels ?? [];
    levelPanel.hidden = levels.length === 0;
    emptyLevels.hidden = levels.length > 0;
    return renderDifficultyRows(levelTable, levels, {
      prefix: 'tech-level',
      detailHeading: 'h5',
      renderTags: (tags) => badgeList(tags, names),
    });
  }
  let updateLevelScoring = renderTypeLevels();
  const options = [];
  for (const type of tech.breakdown) {
    const button = node('button', 'tech-type', type.code === 'none' ? type.name : type.code);
    button.type = 'button';
    button.title = type.name;
    button.setAttribute('aria-label', type.name);
    button.setAttribute('aria-controls', 'tech-type-detail tech-level-breakdown');
    button.setAttribute('aria-pressed', String(type === activeType));
    button.addEventListener('click', () => {
      if (type === activeType) return;
      activeType = type;
      for (const choice of options) choice.setAttribute('aria-pressed', String(choice === button));
      renderTypeDetail(activeType, mode, names);
      updateLevelScoring = renderTypeLevels();
      updateLevelScoring(mode);
    });
    options.push(button);
    $('#tech-types').append(button);
  }
  bindScoringControls('#tech-scoring', (selectedMode) => {
    mode = selectedMode;
    const { gain, topMulti: [bestMulti, ...otherScores] } = tech.scoring[mode];
    const improvement = $('#tech-improvement');
    improvement.replaceChildren(node('h3', 'eyebrow', `Biggest tech improvement · ${mode}`));
    appendGain(improvement, gain, names, true);
    const multiScore = $('#tech-multi-score');
    multiScore.replaceChildren(node('h3', 'eyebrow', 'Best multi-tech score'));
    appendResult(multiScore, bestMulti, mode, names, true);
    appendRankings(multiScore, otherScores, (row, result) => {
      row.append(rankLine(chartName(result, playUrl(result)), `${percent(result.score)} ${mode}`),
        badgeList(result.tags, names));
      const meta = scoreMeta(result);
      if (meta) row.append(node('p', 'muted', meta));
    });
    renderTypeDetail(activeType, mode, names);
    updateLevelScoring(mode);
  });
}
