export const $ = (selector) => document.querySelector(selector);
export const number = new Intl.NumberFormat('en-US');
export const percent = (value) => `${value.toFixed(2)}%`;
export const speed = ({ rate }) => rate ? `${rate}× speed` : null;
export const chartUrl = ({ hash }) => `https://arrowcloud.dance/chart/${encodeURIComponent(hash)}`;
export const playUrl = ({ id }) => `https://arrowcloud.dance/play/${id}`;
export const defaultMode = 'EX';

export function node(tag, className = '', value) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (value !== undefined) element.textContent = value;
  return element;
}

export function link(text, href, className) {
  const anchor = node('a', className, text);
  anchor.href = href;
  return anchor;
}

export function image(source, className) {
  const img = node('img', className);
  img.src = source;
  img.alt = '';
  img.loading = 'lazy';
  img.addEventListener('error', () => img.remove(), { once: true });
  return img;
}

export function chartMeta(chart) {
  const style = chart.style === 'dance-double' ? 'Double' : chart.style === 'dance-single' ? 'Single' : null;
  const level = chart.meter ? [style, chart.meter].filter(Boolean).join(' ') : null;
  return [chart.artist, level].filter(Boolean).join(' · ');
}

export function bindScoringControls(selector, render) {
  const buttons = $(selector).querySelectorAll('[data-mode]');
  function select(mode) {
    for (const button of buttons) {
      button.setAttribute('aria-pressed', String(button.dataset.mode === mode));
    }
    render(mode);
  }
  for (const button of buttons) {
    button.addEventListener('click', () => select(button.dataset.mode));
  }
  select(defaultMode);
}
