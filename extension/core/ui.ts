import { strings } from './i18n';
import TOKENS_CSS from './design/tokens.css?raw';
import COMPONENTS_CSS from './design/components.css?raw';
/**
 * Identidade visual Meia-Noite: tokens (tema escuro), ícones SVG de traço fino e créditos.
 * Usado pela interface dentro das páginas (Shadow DOM) e pelas páginas da extensão.
 */

export const CREDITS = {
  name: 'Marcos Midnight',
  site: 'marcosmidnight.com',
  siteUrl: 'https://marcosmidnight.com',
  whatsapp: '+55 82 9908-3115',
  whatsappUrl: 'https://wa.me/558299083115',
  email: 'marsantosandr@icloud.com',
} as const;

/**
 * Base de cada Shadow DOM nas páginas: isola do site, aplica os tokens e os componentes Meia-Noite
 * (os mesmos arquivos que as páginas da extensão usam, em core/design/).
 */
export const SHADOW_BASE = `
${TOKENS_CSS}
:host { all: initial; }
:host, * { box-sizing: border-box; font-family: var(--font); -webkit-font-smoothing: antialiased; letter-spacing: -0.005em; }
button { font: inherit; color: inherit; cursor: pointer; }
${COMPONENTS_CSS}
`;

const P: Record<string, string> = {
  download: '<path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 20h14"/>',
  chevron: '<path d="m6 9 6 6 6-6"/>',
  more: '<circle cx="5.5" cy="12" r=".9"/><circle cx="12" cy="12" r=".9"/><circle cx="18.5" cy="12" r=".9"/>',
  image: '<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="m20.5 15.5-4.5-4.5-8.5 8.5"/>',
  video: '<rect x="3" y="5.5" width="13" height="13" rx="2"/><path d="m16 10 5-3v10l-5-3"/>',
  frame: '<path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2"/><circle cx="12" cy="12" r="3"/>',
  copy: '<rect x="8.5" y="8.5" width="11" height="11" rx="2"/><path d="M15.5 8.5V6a1.5 1.5 0 0 0-1.5-1.5H6A1.5 1.5 0 0 0 4.5 6v8A1.5 1.5 0 0 0 6 15.5h2.5"/>',
  text: '<path d="M5 6h14M5 10.5h14M5 15h9M5 19.5h6"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  external: '<path d="M14 4.5h5.5V10M19.5 4.5 11 13M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  layers: '<path d="m12 4 8.5 4.5L12 13 3.5 8.5z"/><path d="m3.5 12.5 8.5 4.5 8.5-4.5M3.5 16.5 12 21l8.5-4.5"/>',
  calendar: '<rect x="4" y="5.5" width="16" height="14.5" rx="2"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4"/>',
  globe: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.3 2.4 3.4 5.2 3.4 8.5s-1.1 6.1-3.4 8.5c-2.3-2.4-3.4-5.2-3.4-8.5s1.1-6.1 3.4-8.5"/>',
  play: '<path d="M8 5.5v13l11-6.5z"/>',
  stop: '<rect x="6.5" y="6.5" width="11" height="11" rx="1.5"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  alert: '<path d="M12 4 21 20H3zM12 10v4.5M12 17.5h.01"/>',
  table: '<rect x="4" y="4.5" width="16" height="15" rx="2"/><path d="M4 9.5h16M4 14.5h16M10 9.5v10"/>',
  minus: '<path d="M6 12h12"/>',
  scroll: '<path d="M12 4v16M7.5 15.5 12 20l4.5-4.5M7.5 8.5 12 4l4.5 4.5"/>',
  settings: '<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>',
  mail: '<rect x="3.5" y="5.5" width="17" height="13" rx="2"/><path d="m4 7 8 6 8-6"/>',
  mobile: '<rect x="6.5" y="2.5" width="11" height="19" rx="2.5"/><path d="M10.5 18.5h3"/>',
  shield: '<path d="M12 3.5 5 6.2v5.3c0 4.2 2.9 7.6 7 9 4.1-1.4 7-4.8 7-9V6.2z"/><path d="m9 12 2.2 2.2L15 10.4"/>',
  shieldOff: '<path d="M12 3.5 5 6.2v5.3c0 4.2 2.9 7.6 7 9 4.1-1.4 7-4.8 7-9V6.2z"/><path d="M4.5 4.5l15 15"/>',
  unlock: '<rect x="5" y="10.5" width="14" height="10" rx="2.2"/><path d="M8.5 10.5V7.5a3.5 3.5 0 0 1 6.8-1.2"/>',
  lock: '<rect x="5" y="10.5" width="14" height="10" rx="2.2"/><path d="M8.5 10.5V7.5a3.5 3.5 0 0 1 7 0v3"/>',
  gauge: '<path d="M4.5 16.5a7.5 7.5 0 1 1 15 0"/><path d="m12 16.5 3.8-4.8"/><circle cx="12" cy="16.5" r=".9"/>',
  plus: '<path d="M12 6v12M6 12h12"/>',
  redirect: '<path d="M5 19v-7a4 4 0 0 1 4-4h10"/><path d="m15 4 4 4-4 4"/>',
  camera: '<path d="M4 8.5a2 2 0 0 1 2-2h2l1.5-2h5l1.5 2h2a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z"/><circle cx="12" cy="12.5" r="3.5"/>',
  fullpage: '<path d="M7 3.5h10a1.5 1.5 0 0 1 1.5 1.5v14a1.5 1.5 0 0 1-1.5 1.5H7A1.5 1.5 0 0 1 5.5 19V5A1.5 1.5 0 0 1 7 3.5"/><path d="M12 8v7.5M9 12.5l3 3 3-3"/>',
  viewport: '<rect x="3.5" y="5" width="17" height="14" rx="2"/><path d="M3.5 9h17"/>',
  eyeOff: '<path d="M4 4l16 16M10.6 6.1A9.7 9.7 0 0 1 12 6c5 0 8.5 6 8.5 6a15 15 0 0 1-2.4 3.1M6.5 7.6C4.6 9.2 3.5 12 3.5 12s3.5 6 8.5 6c1.4 0 2.7-.4 3.8-1"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
  phone: '<path d="M6.5 4h3l1.5 4-2 1.5a10 10 0 0 0 5.5 5.5l1.5-2 4 1.5v3a2 2 0 0 1-2 2A15.5 15.5 0 0 1 4.5 6a2 2 0 0 1 2-2"/>',
  flame: '<path d="M12.5 3.5c3.3 3.1 5.5 5.9 5.5 9a6 6 0 0 1-12 0c0-1.7.6-3.2 1.6-4.5.2 1.3.8 2.1 1.7 2.5.2-2.8.9-5.1 3.2-7"/><path d="M12 20.5a2.8 2.8 0 0 0 2.8-2.8c0-1.3-.9-2.4-2.8-3.7-1.9 1.3-2.8 2.4-2.8 3.7A2.8 2.8 0 0 0 12 20.5"/>',
  target: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r=".9"/>',
};

export type IconName = keyof typeof P;

export function icon(name: IconName, cls = 'ic'): string {
  return `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${P[name]}</svg>`;
}

/** A lua da marca (preenchida). */
/** Logo da extensão (a mira), igual ao ícone do Chrome. */
export function logo(cls = 'logo'): string {
  return `<svg class="${cls}" viewBox="0 0 128 128" aria-hidden="true"><rect x="4" y="4" width="120" height="120" rx="30" fill="#3340F0"/><circle cx="64" cy="64" r="30" fill="none" stroke="#fff" stroke-width="12"/><circle cx="64" cy="64" r="9" fill="#fff"/></svg>`;
}

export function moon(cls = 'moon'): string {
  return `<svg class="${cls}" viewBox="0 0 100 100" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="M43.89 14.05A40 40 0 1 0 83.09 68.95 34 34 0 0 1 43.89 14.05Z"/></svg>`;
}

/**
 * @font-face não funciona dentro de Shadow DOM: registra a fonte uma vez no documento,
 * com nome próprio para não interferir no site.
 */
export function ensureFont(getUrl: (path: string) => string) {
  if (document.getElementById('aio-font')) return;
  const st = document.createElement('style');
  st.id = 'aio-font';
  st.textContent = ['latin', 'latin-ext']
    .map(
      (sub) =>
        `@font-face{font-family:"AIO Inter Tight";font-style:normal;font-weight:100 900;font-display:swap;src:url(${getUrl(`/fonts/inter-tight-${sub}.woff2`)}) format("woff2");${
          sub === 'latin' ? 'unicode-range:U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD;' : ''
        }}`,
    )
    .join('');
  (document.head ?? document.documentElement).appendChild(st);
}

const tu = strings({
  en: { by: 'by', createdBy: 'Created by {name}', site: 'Website', email: 'Email' },
  pt: { by: 'por', createdBy: 'Criado por {name}', site: 'Site', email: 'E-mail' },
  de: { by: 'von', createdBy: 'Erstellt von {name}', site: 'Website', email: 'E-Mail' },
});

export const esc = (t: string) => t.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Páginas da extensão: troca <i data-icon="nome"> pelo SVG e preenche [data-credits]. */
export function hydrate(root: ParentNode = document) {
  root.querySelectorAll<HTMLElement>('[data-icon]').forEach((el) => {
    el.outerHTML = icon(el.dataset.icon as IconName);
  });
  root.querySelectorAll<HTMLElement>('[data-logo]').forEach((el) => {
    el.outerHTML = logo();
  });
  root.querySelectorAll<HTMLElement>('[data-moon]').forEach((el) => {
    el.outerHTML = moon();
  });
  root.querySelectorAll<HTMLElement>('[data-credits-mini]').forEach((el) => {
    el.classList.add('credits-mini');
    el.innerHTML = `<span>${tu('by')} <a href="${CREDITS.siteUrl}" target="_blank" rel="noopener">${CREDITS.name}</a></span>
      <span class="links"><a href="${CREDITS.siteUrl}" target="_blank" rel="noopener" title="${CREDITS.site}" aria-label="${tu('site')}">${icon('globe')}</a>
      <a href="${CREDITS.whatsappUrl}" target="_blank" rel="noopener" title="WhatsApp ${CREDITS.whatsapp}" aria-label="WhatsApp">${icon('phone')}</a>
      <a href="mailto:${CREDITS.email}" title="${CREDITS.email}" aria-label="${tu('email')}">${icon('mail')}</a></span>`;
  });
  root.querySelectorAll<HTMLElement>('[data-credits]').forEach((el) => {
    el.classList.add('credits');
    el.innerHTML = `${el.closest('.about') ? '' : `<span>${tu('createdBy', { name: CREDITS.name })}</span>`}
      <a href="${CREDITS.siteUrl}" target="_blank" rel="noopener">${icon('globe')}${CREDITS.site}</a>
      <a href="${CREDITS.whatsappUrl}" target="_blank" rel="noopener">${icon('phone')}${CREDITS.whatsapp}</a>
      <a href="mailto:${CREDITS.email}">${icon('mail')}${CREDITS.email}</a>`;
  });
}
