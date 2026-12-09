import { $, image, node } from './recap-ui.js';
import { defaultPlayerId, isPlayerId, request } from './lib/arrowcloud.mjs';

function openPlayer(id) {
  const url = new URL(location.href);
  if (id === defaultPlayerId) url.searchParams.delete('player');
  else url.searchParams.set('player', id);
  url.hash = '';
  location.assign(url);
}

export function setupPlayerSearch() {
  const form = $('#player-search');
  const input = $('#player-query');
  const panel = $('#player-matches');
  const list = $('#player-results');
  const message = $('#player-search-message');
  const announcement = $('#player-search-announcement');
  let matches = [];
  let active = -1;
  let timer;
  let controller;

  function setActive(index) {
    active = index;
    for (const [position, option] of [...list.children].entries()) {
      option.setAttribute('aria-selected', String(position === index));
    }
    if (index < 0) input.removeAttribute('aria-activedescendant');
    else input.setAttribute('aria-activedescendant', list.children[index].id);
  }

  function close() {
    clearTimeout(timer);
    controller?.abort();
    matches = [];
    setActive(-1);
    panel.hidden = true;
    input.setAttribute('aria-expanded', 'false');
  }

  function showPlayers(players, text) {
    matches = players;
    list.replaceChildren();
    setActive(-1);
    for (const [index, player] of players.entries()) {
      const option = node('li', 'player-match');
      option.id = `player-match-${index}`;
      option.setAttribute('role', 'option');
      option.setAttribute('aria-selected', 'false');
      const avatar = node('span', 'match-avatar', Array.from(player.alias)[0] ?? '?');
      avatar.setAttribute('aria-hidden', 'true');
      if (player.profileImageUrl) avatar.append(image(player.profileImageUrl));
      option.append(avatar, node('span', 'match-name', player.alias));
      option.addEventListener('pointermove', () => setActive(index));
      option.addEventListener('pointerdown', (event) => event.preventDefault());
      option.addEventListener('click', () => openPlayer(player.id));
      list.append(option);
    }
    message.textContent = text;
    message.hidden = !text;
    panel.hidden = false;
    input.setAttribute('aria-expanded', 'true');
    announcement.textContent = text || `${players.length} matching ${players.length === 1 ? 'player' : 'players'}`;
  }

  function update() {
    close();
    const query = input.value.trim();
    if (!query) return;
    timer = setTimeout(async () => {
      const pending = new AbortController();
      controller = pending;
      showPlayers([], 'Searching players…');
      try {
        const { data } = await request('/users', { search: query, limit: 6, orderBy: 'alias' },
          { signal: pending.signal, attempts: 1 });
        if (pending.signal.aborted) return;
        const results = data.filter(({ id, alias }) => isPlayerId(id) && typeof alias === 'string' && alias.length)
          .slice(0, 6);
        showPlayers(results, results.length ? '' : 'No matching players.');
      } catch {
        if (!pending.signal.aborted) showPlayers([], 'Player search is unavailable. Try typing again.');
      }
    }, 200);
  }

  input.addEventListener('input', (event) => {
    if (!event.isComposing) update();
  });
  input.addEventListener('compositionend', update);
  input.addEventListener('focus', update);
  input.addEventListener('blur', close);
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
    }
    if (!matches.length || !['ArrowDown', 'ArrowUp'].includes(event.key)) return;
    event.preventDefault();
    const change = event.key === 'ArrowDown' ? 1 : -1;
    setActive(active < 0 ? (change === 1 ? 0 : matches.length - 1) : (active + change + matches.length) % matches.length);
  });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const selected = matches[Math.max(0, active)];
    if (selected) openPlayer(selected.id);
  });
}
