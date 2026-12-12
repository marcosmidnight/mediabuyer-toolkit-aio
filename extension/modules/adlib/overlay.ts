/**
 * Interface dentro da Biblioteca de Anúncios:
 *  - uma barra em cada anúncio: informações + [Baixar] [opções];
 *  - uma doca flutuante: contador, rolagem automática e "baixar todos".
 */
import { CREDITS, esc, icon, moon, SHADOW_BASE, type IconName } from '@/core/ui';
import { locale } from '@/core/i18n';
import { t } from './i18n';
import { fmtDate, runningFor } from './time';
import type { AdRecord } from './types';

const PLATFORM: Record<string, string> = {
  FACEBOOK: 'Facebook',
  INSTAGRAM: 'Instagram',
  MESSENGER: 'Messenger',
  AUDIENCE_NETWORK: 'Audience Network',
  WHATSAPP: 'WhatsApp',
  THREADS: 'Threads',
};
/** Todas as plataformas onde um anúncio da Meta pode veicular, na ordem do Gerenciador. */
const ALL_PLATFORMS = ['FACEBOOK', 'INSTAGRAM', 'MESSENGER', 'AUDIENCE_NETWORK', 'WHATSAPP', 'THREADS'];
/** Ícones das plataformas (24×24), nas cores das marcas; sem veiculação ficam cinza. */
const PLAT_ICON: Record<string, string> = {
  FACEBOOK: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="11" fill="#0866FF"/><path fill="#fff" d="M13.4 23v-8.1h2.7l.4-3.2h-3.1V9.8c0-.9.3-1.5 1.6-1.5h1.6V5.4c-.3 0-1.3-.1-2.4-.1-2.4 0-4 1.4-4 4.1v2.3H7.6v3.2h2.6V23z"/></svg>',
  INSTAGRAM: '<svg viewBox="0 0 24 24"><defs><radialGradient id="aio-ig" cx=".3" cy="1.05" r="1.2"><stop offset="0" stop-color="#FFD776"/><stop offset=".25" stop-color="#F3A554"/><stop offset=".5" stop-color="#E1306C"/><stop offset=".8" stop-color="#9B36B7"/><stop offset="1" stop-color="#515ECF"/></radialGradient></defs><rect x="1" y="1" width="22" height="22" rx="6.5" fill="url(#aio-ig)"/><rect x="5.5" y="5.5" width="13" height="13" rx="4" fill="none" stroke="#fff" stroke-width="1.8"/><circle cx="12" cy="12" r="3.1" fill="none" stroke="#fff" stroke-width="1.8"/><circle cx="16.1" cy="7.9" r="1" fill="#fff"/></svg>',
  MESSENGER: '<svg viewBox="0 0 24 24"><defs><linearGradient id="aio-ms" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#0099FF"/><stop offset=".6" stop-color="#A033FF"/><stop offset="1" stop-color="#FF5C87"/></linearGradient></defs><path fill="url(#aio-ms)" d="M12 1.5C6.1 1.5 1.5 5.8 1.5 11.6c0 3 1.2 5.6 3.3 7.4v3.5l3.2-1.8c1.2.3 2.6.5 4 .5 5.9 0 10.5-4.3 10.5-10.1S17.9 1.5 12 1.5z"/><path fill="#fff" d="m5.8 14.6 3.1-4.9c.5-.8 1.5-1 2.3-.4l2.4 1.8c.2.2.5.2.7 0l3.3-2.5c.4-.3 1 .2.7.6l-3.1 4.9c-.5.8-1.5 1-2.3.4l-2.4-1.8c-.2-.2-.5-.2-.7 0l-3.3 2.5c-.4.3-1-.2-.7-.6z"/></svg>',
  AUDIENCE_NETWORK: '<svg viewBox="0 0 24 24"><rect x="1" y="1" width="22" height="22" rx="6.5" fill="#1877F2"/><circle cx="12" cy="12" r="2" fill="#fff"/><path fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" d="M8.5 15.5a5 5 0 0 1 0-7m7 0a5 5 0 0 1 0 7M6 18a8.5 8.5 0 0 1 0-12m12 0a8.5 8.5 0 0 1 0 12"/></svg>',
  WHATSAPP: '<svg viewBox="0 0 24 24"><path fill="#25D366" d="M12 1.5A10.4 10.4 0 0 0 3 17.2L1.6 22.4l5.3-1.4A10.4 10.4 0 1 0 12 1.5z"/><path fill="#fff" d="M9.1 6.9c-.2-.5-.4-.5-.6-.5h-.6c-.2 0-.5.1-.8.4-.3.3-1 1-1 2.5s1.1 2.9 1.2 3.1c.2.2 2.1 3.3 5.1 4.5 2.5 1 3 .8 3.6.7.6-.1 1.8-.7 2-1.4.3-.7.3-1.3.2-1.4-.1-.1-.3-.2-.6-.4l-2-1c-.3-.1-.5-.2-.7.1-.2.3-.8 1-.9 1.2-.2.2-.3.2-.6.1-.3-.1-1.3-.5-2.4-1.5-.9-.8-1.5-1.8-1.7-2.1-.2-.3 0-.5.1-.6l.5-.5.3-.5c.1-.2 0-.4 0-.5l-.9-2.2z"/></svg>',
  THREADS: '<svg viewBox="0 0 24 24"><rect x="1.5" y="1.5" width="21" height="21" rx="6" fill="#000" stroke="#555"/><path fill="none" stroke="#fff" stroke-width="1.7" stroke-linecap="round" d="M15.6 10.4c-.4-2-1.8-3.1-3.8-3.1-2.6 0-4.1 2-4.1 4.7s1.5 4.7 4.2 4.7c2 0 3.6-1.1 3.6-2.9 0-1.6-1.3-2.5-3.1-2.5-1.5 0-2.6.7-2.6 1.8 0 1 .9 1.6 2 1.6 1.6 0 2.5-1.3 2.5-3.4"/></svg>',
};
const GENERIC_ICON = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" fill="#6b6b6b"/><circle cx="12" cy="12" r="3" fill="#fff"/></svg>';
const FORMAT: Record<string, () => string> = {
  VIDEO: () => t('fmtVideo'),
  IMAGE: () => t('fmtImage'),
  CAROUSEL: () => t('fmtCarousel'),
  DCO: () => t('fmtDco'),
  DPA: () => t('fmtDpa'),
  MULTI_IMAGES: () => t('fmtMultiImages'),
};

const BAR_CSS = `${SHADOW_BASE}
/* Cabeçalho da moldura de cada anúncio. Só layout; botão, menu e etiqueta vêm de core/design/components.css. */
:host { display: block; }
/* O fundo e os cantos vêm da moldura em volta do anúncio (adlib.content). */
.bar { padding: 11px 7px 9px; color: var(--ink); font-size: var(--fs); line-height: 1.35; }
/* Sem moldura (cartão fora de uma célula): a barra tem fundo próprio no topo do cartão. */
:host([inline]) .bar { margin: 6px 6px 10px; padding: 11px; border-radius: var(--r-lg); background: var(--surface); }
.info { display: flex; flex-wrap: wrap; gap: 6px; }
.info .tag { height: 26px; padding: 0 10px; }

/* plataformas: só os ícones; com cor = veicula, cinza = não. Detalhe no hover. */
.plat { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 9px; }
.pi { position: relative; display: grid; place-items: center; width: 30px; height: 30px; border-radius: var(--r-sm); outline: none; cursor: default;
  transition: background var(--t) var(--ease); }
.pi svg { width: 21px; height: 21px; display: block; transition: filter var(--t) var(--ease), opacity var(--t) var(--ease); }
.pi.no svg { filter: grayscale(1); opacity: .3; }
.pi:hover, .pi:focus-visible { background: var(--hover); }
.pi.no:hover svg, .pi.no:focus-visible svg { opacity: .55; }
.pi .tip { position: absolute; bottom: calc(100% + 6px); left: 50%; z-index: 2; display: none; transform: translateX(-50%); }
.pi:first-child .tip { left: 0; transform: none; }
.pi:last-child .tip { left: auto; right: 0; transform: none; }
.pi .tip small { display: flex; align-items: center; gap: 5px; margin-top: 2px; }
.pi .tip small::before { content: ''; width: 6px; height: 6px; border-radius: 50%; background: currentColor; }
.pi.yes .tip small { color: var(--ok); }
.pi:hover .tip, .pi:focus-visible .tip { display: block; }

.actions { display: flex; gap: 6px; margin-top: 9px; }
.actions .primary { flex: 1; }
.menu { position: fixed; z-index: 2147483646; min-width: 220px; }
.msg { display: flex; gap: 8px; align-items: flex-start; margin-top: 8px; color: var(--ink-2); font-size: var(--fs-sm); word-break: break-word; }
.msg:empty { display: none; }
.msg .ic { width: 14px; height: 14px; margin-top: 1px; }
.msg.ok .ic { color: var(--ok); }
.msg.err { color: var(--err); }
`;

export type AdDownloadKind = 'best' | 'video' | 'image' | 'cover';

export interface BarActions {
  download(kind: AdDownloadKind): Promise<string>;
  copy(what: 'text' | 'id'): Promise<void>;
}

const tag = (ic: IconName, html: string, title = '', cls = '') =>
  `<span class="tag ${cls}"${title ? ` title="${esc(title)}"` : ''}>${icon(ic)}${html}</span>`;

export function createAdBar(ad: AdRecord, actions: BarActions): HTMLElement {
  const host = document.createElement('aio-ad-bar');
  host.style.cssText = 'all:initial;display:block;';
  const root = host.attachShadow({ mode: 'open' });
  const videos = ad.media.filter((m) => m.kind === 'video').length;
  const images = ad.media.length - videos;
  const covers = ad.media.some((m) => m.kind === 'video' && m.previewUrl);
  const on = new Set(ad.platforms);
  const allPlat = [...ALL_PLATFORMS, ...ad.platforms.filter((p) => !ALL_PLATFORMS.includes(p))];
  const platIcons = allPlat
    .map((p) => {
      const yes = on.has(p);
      const name = esc(PLATFORM[p] ?? p);
      return `<span class="pi ${yes ? 'yes' : 'no'}" tabindex="0" role="img" aria-label="${name}: ${esc(yes ? t('runsAria') : t('notRunsAria'))}">${PLAT_ICON[p] ?? GENERIC_ICON}<span class="tip">${name}<small>${esc(yes ? t('running') : t('notRunning'))}</small></span></span>`;
    })
    .join('');
  const quickLabel = esc(videos ? t('downloadVideos', { n: videos }) : images ? t('downloadImages', { n: images }) : t('noMedia'));
  // Até 2 meses basta "N dias"; depois, também em meses/anos.
  const since = ad.daysActive > 60 ? ` · ${runningFor(ad.daysActive)}` : '';

  root.innerHTML = `<style>${BAR_CSS}</style>
    <div class="bar">
      <div class="info">
        <span class="tag ${ad.isActive ? 'ok' : ''}"><i class="dot"></i>${esc(ad.isActive ? t('active') : t('inactive'))}</span>
        ${tag('clock', `<strong class="num">${esc(t('durDays', { n: ad.daysActive }))}</strong>${esc(since)}`, t('runningSince', { date: fmtDate(ad.startDate) }))}
        ${ad.variations > 1 ? tag('layers', `<span class="num">${ad.variations}</span> ${esc(t('variations'))}`) : ''}
        ${tag(videos ? 'video' : 'image', esc(FORMAT[ad.format]?.() ?? ad.format))}
      </div>
      <div class="plat" role="list" aria-label="${esc(t('platforms'))}">${platIcons}</div>
      <div class="actions">
        <button class="btn primary" data-k="best" ${ad.media.length ? '' : 'disabled'} title="${esc(t('bestTitle'))}">${icon('download')}${quickLabel}</button>
        <button class="btn icon" data-k="menu" title="${esc(t('options'))}" aria-haspopup="menu">${icon('more')}</button>
      </div>
      <div class="menu float" role="menu" hidden>
        ${videos ? `<button class="item" data-k="video">${icon('video')}<span>${esc(t('videoHd'))}</span><small class="num">${videos}</small></button>` : ''}
        ${images ? `<button class="item" data-k="image">${icon('image')}<span>${esc(t('images'))}</span><small class="num">${images}</small></button>` : ''}
        ${covers ? `<button class="item" data-k="cover">${icon('frame')}<span>${esc(t('videoCover'))}</span></button>` : ''}
        ${ad.media.length ? '<div class="sep"></div>' : ''}
        <button class="item" data-k="text">${icon('text')}<span>${esc(t('copyText'))}</span></button>
        <button class="item" data-k="id">${icon('copy')}<span>${esc(t('copyId'))}</span><small class="num">${esc(ad.id)}</small></button>
        ${ad.linkUrl ? `<button class="item" data-k="lp">${icon('external')}<span>${esc(t('landingPage'))}</span></button>` : ''}
      </div>
      <div class="msg" role="status"></div>
    </div>`;

  const $ = <T extends HTMLElement>(s: string) => root.querySelector(s) as T;
  const menu = $<HTMLDivElement>('.menu');
  const msg = $<HTMLDivElement>('.msg');
  const say = (text: string, kind: 'info' | 'ok' | 'err' = 'info') => {
    msg.className = `msg ${kind}`;
    msg.innerHTML = text ? `${icon(kind === 'err' ? 'alert' : kind === 'ok' ? 'check' : 'download')}<span></span>` : '';
    if (text) (msg.querySelector('span') as HTMLElement).textContent = text;
  };
  const closeMenu = () => (menu.hidden = true);
  const openMenu = () => {
    const b = $('[data-k=menu]').getBoundingClientRect();
    menu.hidden = false;
    const mh = menu.offsetHeight;
    const mw = menu.offsetWidth;
    menu.style.top = `${b.bottom + mh + 8 > innerHeight ? b.top - mh - 6 : b.bottom + 6}px`;
    menu.style.left = `${Math.max(8, Math.min(b.right - mw, innerWidth - mw - 8))}px`;
  };

  root.addEventListener('click', async (e) => {
    const b = (e.target as Element).closest<HTMLButtonElement>('button[data-k]');
    if (!b) return;
    e.preventDefault();
    e.stopPropagation();
    const k = b.dataset.k!;
    if (k === 'menu') return menu.hidden ? openMenu() : closeMenu();
    closeMenu();
    if (k === 'lp') return void window.open(ad.linkUrl, '_blank', 'noopener');
    try {
      if (k === 'text' || k === 'id') {
        await actions.copy(k);
        return say(k === 'id' ? t('idCopied') : t('textCopied'), 'ok');
      }
      b.disabled = true;
      say(t('downloading'));
      say(await actions.download(k as AdDownloadKind), 'ok');
    } catch (err) {
      say((err as Error).message, 'err');
    } finally {
      b.disabled = false;
    }
  });
  document.addEventListener('mousedown', (e) => !e.composedPath().includes(host) && closeMenu(), true);
  addEventListener('scroll', closeMenu, { passive: true, capture: true });
  for (const ev of ['mousedown', 'mouseup', 'pointerdown', 'pointerup']) host.addEventListener(ev, (e) => e.stopPropagation());
  return host;
}

// ---------------------------------------------------------------------------

const DOCK_CSS = `${SHADOW_BASE}
/* Painel de captura em massa. Só layout; botão, campo, etiqueta e progresso vêm de core/design/components.css. */
.dock { position: fixed; right: 16px; bottom: 16px; z-index: 2147483646; width: 316px; padding: 6px; border-radius: var(--r-xl); font-size: var(--fs);
  animation: aio-rise var(--t-slow) var(--ease-out); }

/* topo */
.head { display: flex; align-items: center; gap: 10px; padding: 6px 6px 8px 8px; }
.logo { display: grid; place-items: center; width: 32px; height: 32px; flex: none; border-radius: var(--r); background: var(--glass-inner); border: 1px solid var(--glass-inner-line); }
.logo .moon { width: 17px; height: 17px; color: var(--ink); }
.ttl { display: flex; flex-direction: column; flex: 1; min-width: 0; line-height: 1.2; }
.ttl strong { font-size: var(--fs-md); font-weight: 600; letter-spacing: -.01em; }
.ttl span { color: var(--ink-3); font-size: var(--fs-xs); }
.mini-n { display: none; font-weight: 500; }

/* blocos */
.body { display: flex; flex-direction: column; gap: 6px; }
.box { padding: 12px; border-radius: var(--r-lg); background: var(--glass-inner); border: 1px solid var(--glass-inner-line); }
.stat { display: flex; align-items: flex-end; gap: 8px; }
.big { font-size: var(--fs-2xl); font-weight: 600; letter-spacing: -.02em; line-height: 1; }
.of { flex: 1; padding-bottom: 2px; color: var(--ink-2); font-size: var(--fs-sm); line-height: 1.25; }
.of b { color: var(--ink); font-weight: 500; }
.phase { align-self: center; }
.phase:empty { display: none; }
.box > .track { margin-top: 12px; }
.note { margin-top: 9px; color: var(--ink-2); font-size: var(--fs-sm); line-height: 1.4; white-space: pre-line; }
.note:empty { display: none; }
.row { display: flex; gap: 6px; margin-top: 12px; }
.row .scroll { flex: 1; }
.box > .label { display: block; margin: 0 0 8px 2px; }

/* o que baixar: seletor múltiplo com cara de segmentado */
.opts.seg { display: grid; grid-template-columns: repeat(3, 1fr); }
.opt { position: relative; display: flex; }
.opt input { position: absolute; opacity: 0; pointer-events: none; }
.opt span { display: flex; flex: 1; align-items: center; justify-content: center; gap: 6px; height: 28px; border-radius: var(--r-xs); color: var(--ink-2);
  font-size: var(--fs-sm); font-weight: 500; cursor: pointer; user-select: none; transition: background var(--t) var(--ease), color var(--t) var(--ease); }
.opt span:hover { color: var(--ink); }
.opt span .ic { width: 14px; height: 14px; }
.opt input:checked + span { background: rgba(255, 255, 255, .14); color: var(--ink); box-shadow: var(--sh-1); }
.opt input:checked + span .ic { color: var(--blue-text); }
.opt input:focus-visible + span { outline: 2px solid var(--blue-text); outline-offset: 1px; }
.all { margin-top: 8px; }
.job { margin-top: 10px; }
.job .track { margin-bottom: 8px; }
.status { color: var(--ink-2); font-size: var(--fs-sm); line-height: 1.4; word-break: break-word; }
.status.err { color: var(--err); }
.job:has(.track[hidden]):has(.status:empty) { display: none; }

/* rodapé */
.credit { padding: 8px 8px 4px; color: var(--ink-3); font-size: var(--fs-xs); }
.credit a { color: var(--ink-2); text-decoration: none; }
.credit a:hover { color: var(--ink); }

/* recolhido: uma pílula com o logo e o número */
.dock.min { width: auto; padding: 4px; border-radius: var(--r-lg); }
.dock.min .head { padding: 0; gap: 8px; }
.dock.min .ttl, .dock.min .body, .dock.min .credit { display: none; }
.dock.min .mini-n { display: block; }
`;

export interface DockState {
  count: number;
  /** Anúncios capturados (comparável ao total da Biblioteca). */
  covered: number;
  /** Os mesmos anúncios contando cada variação. */
  variations: number;
  /** "~N resultados" da Biblioteca, se conhecido. */
  total?: number;
  scrollStatus: string;
  /** A rolagem está esperando mais anúncios chegarem. */
  waiting?: boolean;
  scrolling: boolean;
  hasMore: boolean;
  job?: { running: boolean; done: number; failed: number; total: number; folder: string };
}

export interface DockActions {
  toggleScroll(max: number): void;
  downloadAll(opts: { videos: boolean; images: boolean; csv: boolean }): Promise<void>;
  cancel(): void;
}

export function createDock(actions: DockActions) {
  const host = document.createElement('aio-adlib-dock');
  host.style.cssText = 'all:initial;';
  const root = host.attachShadow({ mode: 'open' });
  const opt = (cls: string, ic: IconName, label: string) =>
    `<label class="opt"><input type="checkbox" class="${cls}" checked><span>${icon(ic)}${label}</span></label>`;
  root.innerHTML = `<style>${DOCK_CSS}</style>
    <div class="dock float" role="region" aria-label="${esc(t('dockAria'))}">
      <div class="head">
        <span class="logo">${moon()}</span>
        <span class="ttl"><strong>${esc(t('bulkCapture'))}</strong><span>${esc(t('adLibrary'))}</span></span>
        <span class="mini-n num"></span>
        <button class="x btn ghost icon sm" title="${esc(t('minimize'))}">${icon('minus')}</button>
      </div>
      <div class="body">
        <div class="box">
          <div class="stat"><span class="big num n">0</span><span class="of"></span><span class="phase"></span></div>
          <div class="track cap" hidden><i class="fill"></i></div>
          <div class="note"></div>
          <div class="row">
            <button class="btn scroll">${icon('scroll')}<span>${esc(t('scrollCapture'))}</span></button>
            <label class="lim field" title="${esc(t('limitTitle'))}">${esc(t('upTo'))}<input type="number" class="limit" placeholder="${esc(t('all'))}" min="10" step="50"></label>
          </div>
        </div>
        <div class="box">
          <span class="label">${esc(t('download'))}</span>
          <div class="opts seg block">${opt('oV', 'video', esc(t('videos')))}${opt('oI', 'image', esc(t('images')))}${opt('oC', 'table', esc(t('sheet')))}</div>
          <button class="btn primary lg block all">${icon('download')}<span>${esc(t('downloadAll'))}</span></button>
          <div class="job"><div class="track jobbar" hidden><i class="fill"></i></div><div class="status" role="status"></div></div>
        </div>
      </div>
      <div class="credit">${esc(t('by'))} <a href="${CREDITS.siteUrl}" target="_blank" rel="noopener">${CREDITS.site}</a></div>
    </div>`;
  const $ = <T extends HTMLElement>(s: string) => root.querySelector(s) as T;
  const dock = $('.dock');
  let state: DockState = { count: 0, covered: 0, variations: 0, scrollStatus: '', scrolling: false, hasMore: true };

  $('.x').addEventListener('click', () => {
    dock.classList.toggle('min');
    const min = dock.classList.contains('min');
    $('.x').innerHTML = icon(min ? 'chevron' : 'minus');
    $('.x').title = min ? t('open') : t('minimize');
  });
  $('.scroll').addEventListener('click', () => actions.toggleScroll(Number($<HTMLInputElement>('.limit').value) || Infinity));
  $('.all').addEventListener('click', async () => {
    if (state.job?.running) return actions.cancel();
    const st = $('.status');
    st.classList.remove('err');
    try {
      await actions.downloadAll({ videos: $<HTMLInputElement>('.oV').checked, images: $<HTMLInputElement>('.oI').checked, csv: $<HTMLInputElement>('.oC').checked });
    } catch (e) {
      st.textContent = (e as Error).message;
      st.classList.add('err');
    }
  });
  for (const ev of ['mousedown', 'mouseup', 'pointerdown', 'pointerup', 'keydown']) host.addEventListener(ev, (e) => e.stopPropagation());

  const setTrack = (el: HTMLElement, value: number, max: number) => {
    (el.querySelector('.fill') as HTMLElement).style.width = `${Math.min(100, (value / Math.max(1, max)) * 100)}%`;
  };

  function update(next: Partial<DockState>) {
    state = { ...state, ...next };
    const total = state.total;
    $('.n').textContent = String(state.covered);
    $('.mini-n').textContent = total ? `${state.covered} / ~${total.toLocaleString(locale())}` : String(state.covered);
    $('.of').innerHTML = total
      ? t('capturedOf', { total: `<b class="num">~${total.toLocaleString(locale())}</b>` })
      : t('captured');

    const waiting = !!state.waiting;
    const complete = !state.hasMore || (!!total && state.covered >= total);
    const phase = $('.phase');
    phase.className = `phase tag ${state.scrolling ? (waiting ? 'warn' : 'info') : complete ? 'ok' : ''}`;
    phase.textContent = state.scrolling ? (waiting ? t('phaseWaiting') : t('phaseCapturing')) : complete ? t('phaseComplete') : '';

    const cap = $('.cap');
    cap.hidden = !total;
    cap.classList.toggle('live', state.scrolling);
    cap.classList.toggle('done', !state.scrolling && complete);
    setTrack(cap, state.covered, total ?? 1);
    const vari = state.variations > state.count ? t('withVariations', { n: state.variations }) : '';
    $('.note').textContent = [state.scrollStatus, vari].filter(Boolean).join('\n');

    const sb = $<HTMLButtonElement>('.scroll');
    sb.className = `btn scroll${state.scrolling ? ' danger' : !state.hasMore ? ' success' : ''}`;
    sb.innerHTML = state.scrolling
      ? `${icon('stop')}<span>${esc(t('stop'))}</span>`
      : state.hasMore
        ? `${icon('scroll')}<span>${esc(t('scrollCapture'))}</span>`
        : `${icon('check')}<span>${esc(t('allLoaded'))}</span>`;

    const all = $<HTMLButtonElement>('.all');
    const bar = $('.jobbar');
    const st = $('.status');
    const j = state.job;
    if (j?.running) {
      all.innerHTML = `${icon('x')}<span>${esc(t('cancelDownload'))}</span>`;
      all.className = 'btn danger lg block all';
      all.disabled = false;
      bar.hidden = false;
      setTrack(bar, j.done, j.total);
      st.classList.remove('err');
      st.textContent = t('jobProgress', { done: j.done, total: j.total, failed: j.failed });
    } else {
      all.innerHTML = `${icon('download')}<span>${esc(t('downloadAll'))}</span>${state.count ? `<span class="num">(${state.count})</span>` : ''}`;
      all.className = 'btn primary lg block all';
      all.disabled = state.count === 0;
      bar.hidden = true;
      if (j) st.textContent = j.total ? t('jobDone', { ok: j.done - j.failed, failed: j.failed, folder: j.folder }) : t('jobSheetOnly', { folder: j.folder });
    }
  }
  update({});
  return { host, update };
}
