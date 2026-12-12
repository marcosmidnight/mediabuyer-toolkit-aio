import { browser } from 'wxt/browser';
import { DEFAULTS, DOCK_POSITIONS, getSettings, initLang, saveSettings, type DockPosition, type Settings } from '@/core/settings';
import { applyI18n, LANGS, setLang, type Lang } from '@/core/i18n';
import { hydrate } from '@/core/ui';
import { t } from './i18n';

await initLang();
const translate = () => {
  applyI18n(document, t);
  el('version').textContent = t('version', { v: browser.runtime.getManifest().version });
  hydrate(); // refaz os créditos no idioma atual
};

const el = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
translate();

const TEXT = ['baseFolder', 'template'] as const;
const BOOL = ['saveAs', 'hoverEnabled', 'dockEnabled', 'speedPageClock', 'antiRedirect'] as const;
const LISTS = ['blockedSites', 'dockHiddenSites', 'redirectAllowSites', 'unblockSites'] as const;

async function load() {
  const s = await getSettings();
  for (const k of TEXT) el<HTMLInputElement>(k).value = s[k];
  for (const k of BOOL) el<HTMLInputElement>(k).checked = s[k];
  for (const k of LISTS) el<HTMLTextAreaElement>(k).value = s[k].join('\n');
  el<HTMLInputElement>('jpgQuality').value = String(s.jpgQuality);
  el<HTMLInputElement>('minSize').value = String(s.minSize);
  el<HTMLSelectElement>('language').value = s.language;
  el<HTMLSelectElement>('shotFormat').value = s.shotFormat;
  el<HTMLSelectElement>('mobileDevice').value = s.mobileDevice;
  const r = document.querySelector<HTMLInputElement>(`input[name=dockPosition][value=${s.dockPosition}]`);
  if (r) r.checked = true;
}

const lines = (id: string) =>
  el<HTMLTextAreaElement>(id)
    .value.split('\n')
    .map((x) => x.trim())
    .filter(Boolean);

function read(): Partial<Settings> {
  const q = Number(el<HTMLInputElement>('jpgQuality').value);
  const lang = el<HTMLSelectElement>('language').value as Lang;
  const out: Partial<Settings> = {
    language: LANGS.includes(lang) ? lang : 'en',
    baseFolder: el<HTMLInputElement>('baseFolder').value.trim(),
    template: el<HTMLInputElement>('template').value.trim() || DEFAULTS.template,
    jpgQuality: Number.isFinite(q) && q > 0 ? Math.min(1, Math.max(0.1, q)) : DEFAULTS.jpgQuality,
    minSize: Math.max(0, Number(el<HTMLInputElement>('minSize').value) || 0),
    shotFormat: el<HTMLSelectElement>('shotFormat').value === 'jpg' ? 'jpg' : 'png',
    mobileDevice: el<HTMLSelectElement>('mobileDevice').value === 'android' ? 'android' : 'iphone',
  };
  const pos = document.querySelector<HTMLInputElement>('input[name=dockPosition]:checked')?.value as DockPosition | undefined;
  if (pos && DOCK_POSITIONS.includes(pos)) out.dockPosition = pos;
  for (const k of BOOL) out[k] = el<HTMLInputElement>(k).checked;
  for (const k of LISTS) out[k] = lines(k);
  return out;
}

// Salva sozinho: na hora para interruptores e listas, com uma pausa curta enquanto digita.
let timer: number | undefined;
let hideTimer: number | undefined;
async function save() {
  clearTimeout(timer);
  const next = await saveSettings(read());
  setLang(next.language);
  translate();
  const saved = el('saved');
  saved.classList.add('show');
  clearTimeout(hideTimer);
  hideTimer = window.setTimeout(() => saved.classList.remove('show'), 1600);
}
document.addEventListener('change', () => void save());
document.addEventListener('input', (e) => {
  if ((e.target as HTMLElement).matches('input[type=text], input[type=number], textarea')) {
    clearTimeout(timer);
    timer = window.setTimeout(() => void save(), 600);
  }
});

// Menu lateral acompanha a rolagem.
const links = [...document.querySelectorAll<HTMLAnchorElement>('.side a')];
const spy = new IntersectionObserver(
  (entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      links.forEach((a) => a.classList.toggle('on', a.hash === `#${e.target.id}`));
    }
  },
  { rootMargin: '-90px 0px -60% 0px' },
);
document.querySelectorAll('main > section').forEach((s) => spy.observe(s));

void load();
