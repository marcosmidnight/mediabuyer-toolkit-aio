/**
 * Barra fixa em todas as páginas, num dos 8 pontos da tela (cantos, meio de cima/baixo, laterais em vertical).
 *
 *   [lua] | Print  Vídeo  Mobile | − 2× + | Desbloq.  Redirect | ⋯
 *
 * - Print: página inteira (área visível e formato no "⋯").
 * - Vídeo: o da página, na maior qualidade (a lista de vídeos detectados fica no "⋯").
 * - Mobile: abre a página como no celular.
 * - Velocidade: universal (vídeo + relógio e timers da página), com atalhos de velocidade.
 * - Desbloquear: botão direito, copiar, atalhos e DevTools neste site.
 * - Anti-redirecionamento: segura navegações sem clique seu e pergunta aqui.
 * Cartões acima da barra: avisos, progresso e o pedido de redirecionamento.
 */
import { browser } from 'wxt/browser';
import { send } from '@/core/messages';
import { getSettings, isSiteBlocked, onSettingsChanged, saveSettings, type DockPosition, type Settings } from '@/core/settings';
import { ensureFont, icon, moon, SHADOW_BASE, type IconName } from '@/core/ui';
import type { RedirectAttempt, RedirectKind } from '@/modules/guard/redirect';
import { vturbPlayer } from '@/modules/video/vturb-page';
import { isTikTok, ttContext } from '@/modules/tiktok/context';
import { ttPathBase } from '@/modules/tiktok/parse';
import { shotPrepare, shotRestore, shotScroll } from './capture';
import { getLang } from '@/core/i18n';
import { t } from './i18n';
import { onFeedArea } from '@/modules/fb/dom';
import { getWarm, startWarm, stopWarm } from '@/modules/warm/engine';
import { NICHE_KEYS, NICHES, WARM_KEY, type WarmState } from '@/modules/warm/plan';
import { t as tw } from '@/modules/warm/i18n';

const PRESETS = [1, 1.5, 2, 2.5, 3, 4, 8, 12, 16];
const PRESETS_CLOCK = [20, 50, 100];
const STEPS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4, 5, 6, 8, 10, 12, 16, 20, 30, 50, 100];

const CSS = `${SHADOW_BASE}
/* Barra das páginas. Só layout; menu, aviso, dica, botão e interruptor vêm de core/design/components.css. */

/* ---------- barra ---------- */
.bar { display: flex; align-items: center; gap: 1px; padding: 4px; border-radius: var(--r-xl);
  /* mesmo vidro de todos os elementos sobre o site (tokens --glass*) */
  background: var(--glass); backdrop-filter: var(--glass-blur); -webkit-backdrop-filter: var(--glass-blur);
  border: 1px solid var(--glass-line); box-shadow: var(--glass-shadow); text-shadow: var(--glass-text-shadow);
  --ink-2: rgba(255, 255, 255, .8); --ink-3: rgba(255, 255, 255, .64); }
@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) { .bar { background: rgba(20, 20, 24, .92); } }
.div { width: 1px; height: 22px; margin: 0 4px; background: rgba(255, 255, 255, .14); flex: none; }

.tool { position: relative; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px;
  min-width: 48px; height: 40px; padding: 0 7px; border: 0; border-radius: var(--r); background: transparent; color: rgba(255, 255, 255, .84);
  transition: background var(--t) var(--ease), color var(--t) var(--ease); }
.tool .ic { width: 18px; height: 18px; filter: drop-shadow(0 1px 1px rgba(0, 0, 0, .35)); }
.tool .lbl { font-size: 10px; font-weight: 500; letter-spacing: .01em; white-space: nowrap; }
.tool:hover { background: rgba(255, 255, 255, .12); color: #fff; }
.tool:focus-visible, .step:focus-visible, .rate:focus-visible { outline: 2px solid var(--blue-text); outline-offset: 1px; }
.tool:disabled { opacity: .4; cursor: default; background: transparent; }
.tool.on { background: var(--blue-soft); color: var(--blue-text); }
.tool.on:hover { background: rgba(51, 64, 240, .26); }
.tool.lime.on { background: var(--lime-soft); color: var(--lime); }
.tool.open { background: rgba(255, 255, 255, .14); color: #fff; }
.tool.brand { min-width: 36px; width: 36px; padding: 0; color: var(--ink); }
.tool.brand .moon { width: 20px; height: 20px; }
.tool.icon { min-width: 36px; width: 36px; padding: 0; }
.tool .badge { position: absolute; top: 3px; right: 6px; text-shadow: none; }
.badge.lime { background: var(--lime); color: var(--on-lime); }

/* velocidade */
.speed { display: flex; align-items: center; height: 40px; border-radius: var(--r); transition: background var(--t) var(--ease); }
.speed.on { background: var(--blue-soft); }
.step { display: grid; place-items: center; width: 24px; height: 40px; border: 0; border-radius: var(--r-sm); background: none; color: rgba(255, 255, 255, .75);
  transition: color var(--t) var(--ease), background var(--t) var(--ease); }
.step:hover { color: #fff; background: rgba(255, 255, 255, .12); }
.step .ic { width: 15px; height: 15px; }
.rate { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; min-width: 52px; height: 40px; padding: 0 4px;
  border: 0; border-radius: var(--r-sm); background: none; color: var(--ink); transition: background var(--t) var(--ease); }
.rate:hover, .rate.open { background: rgba(255, 255, 255, .12); }
.rate b { font-size: 15px; font-weight: 600; letter-spacing: -.01em; }
.rate .lbl { font-size: 10px; font-weight: 500; color: rgba(255, 255, 255, .72); }
.speed.on .rate b { color: var(--blue-text); }

/* recolhida */
.dock.min .bar > :not(.brand):not(.mini-rate) { display: none; }
.dock.min .bar { padding: 3px; border-radius: var(--r-pill); }
.dock.min .tool.brand { border-radius: var(--r-pill); height: 34px; }
.mini-rate { display: none; }
.dock.min .mini-rate:not([hidden]) { display: block; padding: 0 10px 0 2px; color: var(--blue-text); font-size: var(--fs-sm); font-weight: 600; }

/* ---------- menus (componente .menu) ---------- */
.pop { position: fixed; }
.chips { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; padding: 4px 6px 8px; }
.chips .chip { height: 34px; font-weight: 600; }

/* ---------- avisos (componente .toast) ---------- */
.cards { display: flex; flex-direction: column; align-items: center; gap: 8px; width: min(420px, calc(100vw - 24px)); }
.cards:empty { display: none; }
.url { margin-top: 8px; padding: 7px 9px; border-radius: var(--r-sm); background: var(--glass-well); border: 1px solid var(--glass-inner-line);
  font-size: var(--fs-sm); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.url b { font-weight: 600; color: var(--ink); }
.url span { color: var(--ink-2); }

/* ---------- posição ---------- */
.dock { position: fixed; display: flex; gap: 8px; color: var(--ink); font-size: var(--fs); line-height: 1.35; }
.dock[data-pos^="b"] { bottom: 14px; flex-direction: column; }
.dock[data-pos^="t"] { top: 14px; flex-direction: column-reverse; }
.dock[data-pos$="l"] { left: 14px; align-items: flex-start; }
.dock[data-pos$="r"] { right: 14px; align-items: flex-end; }
.dock[data-pos$="c"] { left: 50%; transform: translateX(-50%); align-items: center; }
.dock[data-pos^="m"] { top: 50%; transform: translateY(-50%); align-items: center; }
.dock[data-pos="ml"] { flex-direction: row-reverse; }
.dock[data-pos="mr"] { flex-direction: row; }
.dock[data-pos$="l"] .cards { align-items: flex-start; }
.dock[data-pos$="r"] .cards { align-items: flex-end; }
.dock[data-pos^="t"] .toast { animation-name: aio-drop; }
@keyframes aio-drop { from { opacity: 0; transform: translateY(-6px); } to { opacity: 1; transform: none; } }
.dock[data-pos^="m"] .cards { width: min(400px, calc(100vw - 110px)); }

/* vertical (laterais) */
.dock.v .bar { flex-direction: column; padding: 4px; }
.dock.v .div { width: 22px; height: 1px; margin: 4px 0; }
.dock.v .tool { width: 52px; min-width: 52px; padding: 0; }
.dock.v .tool.brand, .dock.v .tool.icon { width: 52px; min-width: 52px; height: 36px; }
.dock.v .speed { flex-direction: column-reverse; height: auto; width: 52px; }
.dock.v .step { width: 52px; height: 22px; }
.dock.v .rate { min-width: 52px; width: 52px; }
.dock.v .tool .badge { right: 4px; }
.dock.v.min .bar { padding: 3px; border-radius: var(--r-pill); }
.dock.v.min .tool.brand { width: 34px; min-width: 34px; }
.dock.v.min .mini-rate:not([hidden]) { padding: 2px 0 8px; text-align: center; }
@media (max-height: 600px) {
  .dock.v .tool .lbl, .dock.v .rate .lbl { display: none; }
  .dock.v .tool, .dock.v .tool.brand, .dock.v .tool.icon { width: 44px; min-width: 44px; height: 36px; }
  .dock.v .speed, .dock.v .step, .dock.v .rate { width: 44px; min-width: 44px; }
  .dock.v .rate { height: 36px; }
  .dock.v .step { height: 20px; }
  .dock.v .div { width: 20px; margin: 3px 0; }
}

/* seletor de posição (no menu "⋯") */
.posgrid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 4px; width: 148px; margin: 2px 10px 8px; padding: 5px; border-radius: var(--r);
  border: 1px solid var(--glass-inner-line); background: var(--glass-well); }
.posgrid button, .posgrid i { height: 28px; border-radius: var(--r-xs); }
.posgrid button { display: flex; align-items: center; justify-content: center; padding: 4px 5px; border: 1px solid var(--glass-inner-line); background: var(--glass-inner);
  transition: background var(--t) var(--ease), border-color var(--t) var(--ease); }
.posgrid button::after { content: ''; width: 14px; height: 4px; border-radius: 2px; background: var(--ink-3); }
.posgrid button[data-pos^="m"]::after { width: 4px; height: 13px; }
.posgrid button[data-pos^="t"] { align-items: flex-start; }
.posgrid button[data-pos^="b"] { align-items: flex-end; }
.posgrid button[data-pos$="l"] { justify-content: flex-start; }
.posgrid button[data-pos$="r"] { justify-content: flex-end; }
.posgrid button:hover { border-color: var(--line-2); }
.posgrid button.on { background: var(--blue); border-color: var(--blue); }
.posgrid button.on::after { background: #fff; }

/* dica (componente .tip) */
.tip { position: fixed; }

/* tela estreita (inclusive a janela do modo mobile): só ícones */
@media (max-width: 640px) {
  .tool .lbl, .rate .lbl { display: none; }
  .tool { min-width: 36px; height: 40px; padding: 0 7px; }
  .tool.brand, .tool.icon { width: 36px; min-width: 36px; }
  .speed, .step, .rate { height: 40px; }
  .step { width: 22px; }
  .rate { min-width: 40px; }
  .div { margin: 0 2px; }
  .tool .badge { top: 1px; right: 1px; }
}

/* ---------- aquecimento (painel do botão Aquecer) ---------- */
.chips.niches { grid-template-columns: repeat(2, 1fr); }
.chips.niches .chip { height: 32px; font-size: var(--fs-sm); font-weight: 500; }
.warmrow { margin: 0 6px 8px; }
.warmrow .field { display: flex; width: 100%; }
.warmrow .field input { flex: 1; width: auto; text-align: left; }
.warmgo { margin: 0 6px 6px; width: calc(100% - 12px); }
`;

interface StreamOption {
  key: string;
  label: string;
  blocked: boolean;
  note: string;
}

type Responder = (r: unknown) => void;
const fmtRate = (r: number) => `${Number.isInteger(r) ? r : getLang() === 'en' ? String(r) : String(r).replace('.', ',')}×`;
const siteHost = () => location.hostname.replace(/^www\./, '');
const HOLD_TITLE = (): Record<RedirectKind, string> => ({
  link: t('holdLink'),
  newtab: t('holdNewtab'),
  form: t('holdForm'),
  auto: t('holdAuto'),
});

export async function startDock() {
  let settings: Settings = await getSettings();
  const dockVisible = () => settings.dockEnabled && !isSiteBlocked(settings, location.hostname, settings.dockHiddenSites);
  ensureFont((p) => browser.runtime.getURL(p as '/'));

  const host = document.createElement('aio-dock-root');
  host.style.cssText = 'all:initial;position:fixed;top:0;left:0;width:0;height:0;z-index:2147483646;';
  const root = host.attachShadow({ mode: 'closed' });
  const tool = (cls: string, ic: IconName, label: string, tip: string) =>
    `<button class="tool ${cls}" type="button" data-tip="${tip}" aria-label="${tip}">${icon(ic)}<span class="lbl">${label}</span></button>`;
  root.innerHTML = `<style>${CSS}</style>
    <div class="dock">
      <div class="cards"></div>
      <div class="bar" role="toolbar" aria-label="AIO">
        <button class="tool brand" type="button" data-tip="${t('collapseBar')}" aria-label="${t('collapseBar')}">${moon()}</button>
        <span class="mini-rate num" hidden></span>
        <div class="div"></div>
        ${tool('shot', 'camera', t('shot'), t('shotTip'))}
        ${tool('vid', 'video', t('video'), t('videoTip'))}
        ${tool('mob', 'mobile', t('mobile'), t('mobileTip'))}
        <div class="div fb" hidden></div>
        ${tool('warm', 'flame', t('warm'), t('warmTip'))}
        ${tool('ads', 'target', t('ads'), t('adsTip'))}
        <div class="div"></div>
        <div class="speed">
          <button class="step down" type="button" data-tip="${t('slower')}" aria-label="${t('slower')}">${icon('minus')}</button>
          <button class="rate" type="button" data-tip="${t('speed')}" aria-haspopup="dialog"><b class="num">1×</b><span class="lbl">${t('speed')}</span></button>
          <button class="step up" type="button" data-tip="${t('faster')}" aria-label="${t('faster')}">${icon('plus')}</button>
        </div>
        <div class="div"></div>
        ${tool('unl', 'lock', t('unlock'), t('unlockTip'))}
        ${tool('red lime', 'shield', t('redirect'), t('antiRedirect'))}
        <div class="div"></div>
        <button class="tool icon more" type="button" data-tip="${t('moreOptions')}" aria-label="${t('moreOptions')}" aria-haspopup="menu">${icon('more')}</button>
      </div>
    </div>
    <div class="pop menu float" role="menu" hidden></div>
    <div class="tip" hidden></div>`;
  const $ = <T extends HTMLElement>(s: string) => root.querySelector(s) as T;
  const dock = $<HTMLDivElement>('.dock');
  const bar = $<HTMLDivElement>('.bar');
  const pop = $<HTMLDivElement>('.pop');
  const tipEl = $<HTMLDivElement>('.tip');
  const cards = $<HTMLDivElement>('.cards');
  const shotBtn = $<HTMLButtonElement>('.shot');
  const vidBtn = $<HTMLButtonElement>('.vid');
  const mobBtn = $<HTMLButtonElement>('.mob');
  const unlBtn = $<HTMLButtonElement>('.unl');
  const redBtn = $<HTMLButtonElement>('.red');
  const speedBox = $<HTMLDivElement>('.speed');
  const rateBtn = $<HTMLButtonElement>('.rate');
  const miniRate = $<HTMLSpanElement>('.mini-rate');
  const warmBtn = $<HTMLButtonElement>('.warm');
  const adsBtn = $<HTMLButtonElement>('.ads');

  // A barra só aparece se estiver ligada; o pedido de redirecionamento aparece sempre.
  let redirectCard: HTMLElement | null = null;
  const mount = () => {
    const show = !document.fullscreenElement && (dockVisible() || !!redirectCard);
    bar.hidden = !dockVisible();
    if (show) {
      if (!host.isConnected) document.documentElement.appendChild(host);
    } else host.remove();
  };

  // ---------- posição ----------
  let pos: DockPosition = settings.dockPosition;
  const applyPos = () => {
    pos = settings.dockPosition;
    dock.dataset.pos = pos;
    dock.classList.toggle('v', pos === 'ml' || pos === 'mr');
  };
  /** Põe um painel/dica do lado de dentro da tela, saindo da barra: acima, abaixo ou ao lado. */
  function placeNear(el: HTMLElement, r: DOMRect, b: DOMRect, gap: number) {
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const clampX = (x: number) => Math.min(innerWidth - w - 8, Math.max(8, x));
    const clampY = (y: number) => Math.min(innerHeight - h - 8, Math.max(8, y));
    if (pos === 'ml' || pos === 'mr') {
      el.style.top = `${clampY(r.top + r.height / 2 - h / 2)}px`;
      el.style.left = `${clampX(pos === 'ml' ? b.right + gap : b.left - w - gap)}px`;
    } else {
      el.style.left = `${clampX(r.left + r.width / 2 - w / 2)}px`;
      el.style.top = `${clampY(pos[0] === 't' ? b.bottom + gap : b.top - h - gap)}px`;
    }
  }

  // ---------- recolher ----------
  const setCollapsed = (v: boolean, save = true) => {
    dock.classList.toggle('min', v);
    const b = $<HTMLButtonElement>('.brand');
    b.dataset.tip = v ? t('openBar') : t('collapseBar');
    b.setAttribute('aria-label', b.dataset.tip);
    closePop();
    if (save) void browser.storage.local.set({ dockCollapsed: v });
  };

  // ---------- dica ----------
  let tipTimer: number | undefined;
  root.addEventListener('pointerover', (e) => {
    const t = (e.target as HTMLElement).closest?.('[data-tip]') as HTMLElement | null;
    clearTimeout(tipTimer);
    tipEl.hidden = true;
    if (!t || !pop.hidden) return;
    tipTimer = window.setTimeout(() => {
      tipEl.innerHTML = '';
      tipEl.append(t.dataset.tip ?? '');
      tipEl.hidden = false;
      placeNear(tipEl, t.getBoundingClientRect(), t.getBoundingClientRect(), 10);
    }, 450);
  });
  root.addEventListener('pointerout', () => {
    clearTimeout(tipTimer);
    tipEl.hidden = true;
  });

  // ---------- cartões ----------
  let statusCard: HTMLElement | null = null;
  let statusTimer: number | undefined;
  function card(kind: 'info' | 'ok' | 'err' | 'redirect', ic: IconName, title: string, sub = '', closable = false) {
    const c = document.createElement('div');
    c.className = `toast float ${kind === 'redirect' ? 'warn redirect' : kind}`;
    c.innerHTML = `${icon(ic)}<div class="body"><div class="title"></div><div class="sub"></div></div>${closable ? `<button class="x" type="button" aria-label="${t('close')}">${icon('x')}</button>` : ''}`;
    (c.querySelector('.title') as HTMLElement).textContent = title;
    (c.querySelector('.sub') as HTMLElement).textContent = sub;
    return c;
  }
  function status(title: string, kind: 'info' | 'ok' | 'err' = 'info', sub = '', progress?: number | null) {
    clearTimeout(statusTimer);
    statusCard?.remove();
    const ic: IconName = kind === 'ok' ? 'check' : kind === 'err' ? 'alert' : 'clock';
    const c = card(kind, ic, title, sub, kind !== 'info');
    if (progress !== undefined) {
      const p = document.createElement('div');
      p.className = progress === null ? 'track indet' : 'track live';
      p.innerHTML = '<i class="fill"></i>';
      if (progress !== null) (p.firstChild as HTMLElement).style.width = `${Math.round(progress * 100)}%`;
      c.querySelector('.body')!.appendChild(p);
    }
    c.querySelector('.x')?.addEventListener('click', () => clearStatus());
    cards.appendChild(c);
    statusCard = c;
    if (kind !== 'info') statusTimer = window.setTimeout(clearStatus, kind === 'err' ? 8000 : 5000);
    mount();
  }
  function clearStatus() {
    clearTimeout(statusTimer);
    statusCard?.remove();
    statusCard = null;
  }

  // ---------- painéis ----------
  let popFor: HTMLElement | null = null;
  function closePop() {
    pop.hidden = true;
    popFor?.classList.remove('open');
    popFor = null;
  }
  function openPop(anchor: HTMLElement, build: () => void) {
    if (popFor === anchor) return closePop();
    closePop();
    tipEl.hidden = true;
    pop.innerHTML = '';
    build();
    pop.hidden = false;
    popFor = anchor;
    anchor.classList.add('open');
    placeNear(pop, anchor.getBoundingClientRect(), bar.getBoundingClientRect(), 8);
  }
  const head = (t: string) => pop.appendChild(Object.assign(document.createElement('div'), { className: 'head', textContent: t }));
  const note = (t: string) => pop.appendChild(Object.assign(document.createElement('div'), { className: 'note', textContent: t }));
  function item(label: string, ic: IconName, run: () => void, hint = '', tick = false, disabled = false) {
    const b = document.createElement('button');
    b.className = 'item';
    b.type = 'button';
    b.disabled = disabled;
    b.innerHTML = `${icon(ic)}<span></span>${tick ? icon('check', 'ic tick') : '<small></small>'}`;
    b.querySelector('span')!.textContent = label;
    if (!tick && hint) b.querySelector('small')!.textContent = hint;
    b.addEventListener('click', () => {
      closePop();
      run();
    });
    pop.appendChild(b);
  }
  function toggle(label: string, on: boolean, change: (v: boolean) => void) {
    const b = document.createElement('button');
    b.className = `item switch${on ? ' on' : ''}`;
    b.type = 'button';
    b.setAttribute('role', 'switch');
    b.setAttribute('aria-checked', String(on));
    b.innerHTML = '<span></span><i class="tg"></i>';
    b.querySelector('span')!.textContent = label;
    b.addEventListener('click', () => {
      const v = !b.classList.contains('on');
      b.classList.toggle('on', v);
      b.setAttribute('aria-checked', String(v));
      change(v);
    });
    pop.appendChild(b);
  }

  // ---------- print ----------
  let shooting = false;
  async function shoot(mode: 'full' | 'visible') {
    if (shooting) return;
    shooting = true;
    shotBtn.disabled = true;
    try {
      const r = await send<{ ok: boolean; files: string[] }>({ type: 'page-shot', mode });
      status(r.files.length > 1 ? t('shotSavedParts', { n: r.files.length }) : t('shotSaved'), 'ok');
    } catch (e) {
      status(t('shotFailed'), 'err', (e as Error).message);
    } finally {
      shooting = false;
      shotBtn.disabled = false;
    }
  }
  shotBtn.addEventListener('click', () => void shoot('full'));

  // ---------- vídeo ----------
  let streams: StreamOption[] = [];
  let refreshTimer: number | undefined;
  async function refreshVideos() {
    try {
      streams = (await send<{ ok: boolean; items: StreamOption[] }>({ type: 'video-list-self' })).items;
    } catch {
      streams = [];
    }
    const n = isTikTok() ? 1 : streams.filter((s) => !s.blocked).length || (vturbPlayer() ? 1 : 0);
    vidBtn.disabled = n === 0;
    vidBtn.dataset.tip = n ? t('videoTip') : t('noVideoYet');
    vidBtn.querySelector('.badge')?.remove();
    if (n > 1) vidBtn.insertAdjacentHTML('beforeend', `<b class="badge num">${n}</b>`);
  }
  const scheduleRefresh = () => {
    clearTimeout(refreshTimer);
    refreshTimer = window.setTimeout(() => void refreshVideos(), 1200);
  };
  async function downloadVideo(key?: string) {
    try {
      if (!key && isTikTok()) {
        const tt = ttContext(null);
        if (!tt) throw new Error(t('ttNoData'));
        await send({ type: 'tt-download', urls: tt.urls, pathBase: ttPathBase(tt), label: tt.desc.slice(0, 60) || `TikTok ${tt.id}` });
        status(t('downloadingTikTok', { quality: tt.quality }));
        statusTimer = window.setTimeout(clearStatus, 3500);
        return;
      }
      if (key) await send({ type: 'video-download-self', key });
      else await send({ type: 'video-download-best', player: vturbPlayer() });
      status(vturbPlayer() && !key ? t('downloadingVsl') : t('downloadingVideo'));
      statusTimer = window.setTimeout(clearStatus, 3500);
    } catch (e) {
      status(t('videoFailed'), 'err', (e as Error).message);
    }
  }
  vidBtn.addEventListener('click', () => void downloadVideo());

  // ---------- mobile ----------
  let mobileActive = false;
  function setMobile(active: boolean, device = '') {
    mobileActive = active;
    mobBtn.classList.toggle('on', active);
    mobBtn.querySelector('.lbl')!.textContent = active ? t('exit') : t('mobile');
    mobBtn.dataset.tip = active ? t('exitMobileTip') : t('mobileTip');
  }
  mobBtn.addEventListener('click', async () => {
    try {
      if (mobileActive) await send({ type: 'mobile-exit' });
      else {
        const r = await send<{ ok: boolean; device: string }>({ type: 'mobile-open' });
        status(t('openedAs', { device: r.device }), 'ok');
      }
    } catch (e) {
      status(t('mobileFailed'), 'err', (e as Error).message);
    }
  });

  // ---------- velocidade ----------
  let rate = 1;
  function showRate(r: number) {
    rate = r;
    rateBtn.querySelector('b')!.textContent = fmtRate(r);
    speedBox.classList.toggle('on', r !== 1);
    miniRate.hidden = r === 1;
    miniRate.textContent = fmtRate(r);
  }
  async function setRate(r: number) {
    try {
      showRate((await send<{ ok: boolean; rate: number }>({ type: 'speed-set', rate: r })).rate);
    } catch (e) {
      status(t('speedFailed'), 'err', (e as Error).message);
    }
  }
  const stepRate = (dir: 1 | -1) => {
    let i = STEPS.findIndex((s) => s >= rate - 1e-9);
    if (i < 0) i = STEPS.length - 1;
    const at = STEPS[i] === rate ? i + dir : dir > 0 ? i : i - 1;
    const max = settings.speedPageClock ? STEPS.length - 1 : STEPS.indexOf(16);
    void setRate(STEPS[Math.min(max, Math.max(0, at))]);
  };
  $('.step.down').addEventListener('click', () => stepRate(-1));
  $('.step.up').addEventListener('click', () => stepRate(1));
  rateBtn.addEventListener('click', () =>
    openPop(rateBtn, () => {
      head(t('speed'));
      const chips = document.createElement('div');
      chips.className = 'chips';
      for (const p of settings.speedPageClock ? [...PRESETS, ...PRESETS_CLOCK] : PRESETS) {
        const c = document.createElement('button');
        c.type = 'button';
        c.className = `chip num${p === rate ? ' on' : ''}`;
        c.textContent = fmtRate(p);
        c.addEventListener('click', () => {
          closePop();
          void setRate(p);
        });
        chips.appendChild(c);
      }
      pop.appendChild(chips);
      toggle(t('speedClock'), settings.speedPageClock, (v) => void saveSettings({ speedPageClock: v }));
    }),
  );

  // ---------- desbloquear ----------
  const unblocked = () => settings.unblockSites.some((d) => d.replace(/^www\./, '') === siteHost());
  function showUnblock() {
    const on = unblocked();
    unlBtn.classList.toggle('on', on);
    unlBtn.innerHTML = `${icon(on ? 'unlock' : 'lock')}<span class="lbl">${on ? t('unlocked') : t('unlock')}</span>`;
    unlBtn.dataset.tip = on ? t('unlockedTip') : t('unlockTip');
  }
  unlBtn.addEventListener('click', async () => {
    const on = !unblocked();
    try {
      await send({ type: 'unblock-set', on });
      status(on ? t('unlockOn') : t('unlockOff'), 'ok');
    } catch (e) {
      status(t('unlockFailed'), 'err', (e as Error).message);
    }
  });

  // ---------- anti-redirecionamento ----------
  let blockedCount = 0;
  const redirectOn = () => settings.antiRedirect && !isSiteBlocked(settings, location.hostname, settings.redirectAllowSites);
  function showRedirect() {
    const on = redirectOn();
    redBtn.classList.toggle('on', on);
    redBtn.innerHTML = `${icon(on ? 'shield' : 'shieldOff')}<span class="lbl">${t('redirect')}</span>${blockedCount ? `<b class="badge lime num">${blockedCount}</b>` : ''}`;
    redBtn.dataset.tip = on ? t('redirectOn') : settings.antiRedirect ? t('redirectAllowed') : t('redirectOff');
  }
  redBtn.addEventListener('click', () => {
    if (redirectOn()) void saveSettings({ antiRedirect: false });
    else
      void saveSettings({
        antiRedirect: true,
        redirectAllowSites: settings.redirectAllowSites.filter((d) => d.replace(/^www\./, '') !== siteHost()),
      });
  });
  document.addEventListener('aio-redirect', (e) => {
    const a = (e as CustomEvent<RedirectAttempt>).detail;
    if (!a) return;
    blockedCount++;
    if (redirectCard && redirectCard.dataset.url === a.url) {
      redirectCard.querySelector('.count')!.textContent = t('attempts', { n: a.count });
      return showRedirect();
    }
    redirectCard?.remove();
    let u: URL | undefined;
    try {
      u = new URL(a.url);
    } catch {
      /* mostra o texto como veio */
    }
    const c = card('redirect', a.kind === 'auto' ? 'redirect' : 'external', HOLD_TITLE()[a.kind] ?? t('holdAuto'));
    c.dataset.url = a.url;
    const body = c.querySelector('.body')!;
    const url = document.createElement('div');
    url.className = 'url';
    url.title = a.url;
    if (u) url.append(Object.assign(document.createElement('b'), { textContent: u.hostname }), Object.assign(document.createElement('span'), { textContent: u.pathname + u.search === '/' ? '' : u.pathname + u.search }));
    else url.textContent = a.url;
    body.appendChild(url);
    body.appendChild(Object.assign(document.createElement('div'), { className: 'sub count', textContent: a.count > 1 ? t('attempts', { n: a.count }) : '' }));
    const actions = document.createElement('div');
    actions.className = 'actions';
    const btn = (label: string, cls: string, run: () => void) => {
      const b = Object.assign(document.createElement('button'), { type: 'button', className: `btn sm ${cls}`, textContent: label });
      b.addEventListener('click', () => {
        redirectCard?.remove();
        redirectCard = null;
        mount();
        run();
      });
      actions.appendChild(b);
    };
    btn(t('allow'), 'primary', () => a.allow());
    btn(t('alwaysSite'), '', () => a.allowSite());
    btn(t('block'), 'ghost', () => a.reject());
    body.appendChild(actions);
    cards.prepend(c);
    redirectCard = c;
    showRedirect();
    mount();
  });

  // ---------- Facebook: aquecimento e anúncios ----------
  // Só fazem sentido no feed e nas buscas; a Biblioteca tem interface própria.
  const fbArea = onFeedArea();
  let warmState: WarmState | null = null;
  let warmNote = '';

  function showWarm() {
    const run = !!warmState?.running;
    warmBtn.classList.toggle('on', run);
    warmBtn.querySelector('.lbl')!.textContent = run ? t('warmStop') : t('warm');
    warmBtn.querySelector('.badge')?.remove();
    if (run && warmState) warmBtn.insertAdjacentHTML('beforeend', `<b class="badge num">${warmState.step + 1}</b>`);
    warmBtn.dataset.tip = run ? warmNote || t('warmRunning') : t('warmTip');
  }
  function showAds() {
    adsBtn.classList.toggle('on', settings.adSpotlight);
    adsBtn.dataset.tip = settings.adSpotlight ? t('adsOnTip') : t('adsTip');
  }

  function warmPop() {
    head(t('warmNiche'));
    let chosen = settings.warmNiche;

    const row = document.createElement('div');
    row.className = 'warmrow';
    row.innerHTML = '<label class="field"><input type="text" spellcheck="false"></label>';
    const input = row.querySelector('input') as HTMLInputElement;
    input.placeholder = tw('customPlaceholder');

    const chips = document.createElement('div');
    chips.className = 'chips niches';
    const paint = () => chips.querySelectorAll<HTMLElement>('.chip').forEach((c) => c.classList.toggle('on', c.dataset.k === chosen));
    for (const k of NICHE_KEYS) {
      const c = document.createElement('button');
      c.type = 'button';
      c.className = 'chip';
      c.dataset.k = k;
      c.textContent = tw(NICHES[k].labelKey as Parameters<typeof tw>[0]);
      c.addEventListener('click', () => {
        chosen = k;
        input.value = '';
        paint();
      });
      chips.appendChild(c);
    }
    pop.appendChild(chips);

    input.addEventListener('input', () => {
      if (input.value.trim()) {
        chosen = '';
        paint();
      }
    });
    pop.appendChild(row);

    const go = document.createElement('button');
    go.type = 'button';
    go.className = 'btn primary warmgo';
    go.innerHTML = `${icon('flame')}<span></span>`;
    go.querySelector('span')!.textContent = t('warmStart');
    const fire = () => {
      const custom = input.value.trim();
      if (!custom && !chosen) return;
      closePop();
      if (!custom) void saveSettings({ warmNiche: chosen });
      status(t('warmStarted'), 'ok');
      void startWarm(custom || chosen, !!custom);
    };
    go.addEventListener('click', fire);
    input.addEventListener('keydown', (e) => e.key === 'Enter' && fire());
    pop.appendChild(go);
    paint();
  }

  warmBtn.addEventListener('click', (e) => {
    if (warmState?.running) {
      void stopWarm();
      status(t('warmStopped'), 'ok');
      return;
    }
    openPop(e.currentTarget as HTMLElement, warmPop);
  });
  adsBtn.addEventListener('click', () => {
    const on = !settings.adSpotlight;
    void saveSettings({ adSpotlight: on });
    status(on ? t('adsOn') : t('adsOff'), 'ok');
  });
  document.addEventListener('aio-warm-note', (e) => {
    const d = (e as CustomEvent<{ note: string; step: number; total: number }>).detail;
    warmNote = d.total > 0 ? `${t('warmStep', { n: d.step, total: d.total })} · ${d.note}` : d.note;
    showWarm();
  });
  browser.storage.onChanged.addListener((ch, area) => {
    if (area !== 'local' || !ch[WARM_KEY]) return;
    const was = warmState?.running;
    warmState = (ch[WARM_KEY].newValue as WarmState | null) ?? null;
    if (was && !warmState?.running) status(t('warmDone'), 'ok');
    showWarm();
  });

  // ---------- mais ----------
  $('.more').addEventListener('click', (e) =>
    openPop(e.currentTarget as HTMLElement, () => {
      head(t('shot'));
      item(t('fullPage'), 'fullpage', () => void shoot('full'));
      item(t('visibleArea'), 'viewport', () => void shoot('visible'));
      item(t('saveAsPng'), 'image', () => void saveSettings({ shotFormat: 'png' }), '', settings.shotFormat === 'png');
      item(t('saveAsJpg'), 'image', () => void saveSettings({ shotFormat: 'jpg' }), '', settings.shotFormat === 'jpg');
      head(vturbPlayer() ? t('videosVturb') : t('videos'));
      if (!streams.length && !vturbPlayer()) note(t('noneYet'));
      else item(t('bestQuality'), 'download', () => void downloadVideo());
      for (const s of streams.slice(0, 6)) item(s.label, 'video', () => void downloadVideo(s.key), s.blocked ? t('blocked') : '', false, s.blocked);
      head(t('bar'));
      const grid = document.createElement('div');
      grid.className = 'posgrid';
      const names: Record<DockPosition, string> = { tl: t('posTl'), tc: t('posTc'), tr: t('posTr'), ml: t('posMl'), mr: t('posMr'), bl: t('posBl'), bc: t('posBc'), br: t('posBr') };
      for (const p of ['tl', 'tc', 'tr', 'ml', '', 'mr', 'bl', 'bc', 'br'] as const) {
        if (!p) {
          grid.appendChild(document.createElement('i'));
          continue;
        }
        const c = Object.assign(document.createElement('button'), { type: 'button', className: p === pos ? 'on' : '', title: names[p] });
        c.dataset.pos = p;
        c.setAttribute('aria-label', names[p]);
        c.addEventListener('click', () => {
          closePop();
          void saveSettings({ dockPosition: p });
        });
        grid.appendChild(c);
      }
      pop.appendChild(grid);
      item(t('collapse'), 'minus', () => setCollapsed(true));
      item(t('hideOn', { site: siteHost() }), 'eyeOff', () => void saveSettings({ dockHiddenSites: [...settings.dockHiddenSites, siteHost()] }));
      item(t('settings'), 'settings', () => void send({ type: 'open-options' }).catch(() => {}));
    }),
  );
  $('.brand').addEventListener('click', () => setCollapsed(!dock.classList.contains('min')));

  // ---------- eventos gerais ----------
  for (const t of ['mousedown', 'mouseup', 'pointerdown', 'pointerup', 'click', 'contextmenu']) host.addEventListener(t, (e) => e.stopPropagation());
  document.addEventListener('mousedown', (e) => {
    if (popFor && !e.composedPath().includes(host)) closePop();
  }, true);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closePop();
  }, true);
  document.addEventListener('fullscreenchange', mount);

  browser.runtime.onMessage.addListener((msg: { type?: string; mode?: 'full' | 'visible'; y?: number; index?: number; active?: boolean; rate?: number }, _s, reply: Responder) => {
    switch (msg?.type) {
      case 'shot-prepare':
        clearStatus();
        closePop();
        tipEl.hidden = true;
        shotPrepare(msg.mode ?? 'full').then(reply, () => reply(undefined));
        return true;
      case 'shot-scroll':
        shotScroll(msg.y ?? 0, msg.index ?? 0).then(reply, () => reply(scrollY));
        return true;
      case 'shot-restore':
        shotRestore();
        if (shooting) status(t('buildingShot'), 'info', '', null);
        reply(true);
        return;
      case 'aio-media-changed':
        scheduleRefresh();
        return;
      case 'aio-speed':
        showRate(msg.rate ?? 1);
        return;
      case 'aio-mobile-state':
        setMobile(!!msg.active);
        if (!msg.active) status(t('mobileOff'), 'err');
        return;
    }
    return;
  });

  onSettingsChanged((s) => {
    settings = s;
    if (s.dockPosition !== pos) {
      closePop();
      applyPos();
    }
    showUnblock();
    showRedirect();
    showAds();
    mount();
  });

  applyPos();
  setCollapsed(!!(await browser.storage.local.get('dockCollapsed')).dockCollapsed, false);
  showUnblock();
  showRedirect();
  // Aquecer e Anúncios só aparecem no Facebook.
  for (const el of [warmBtn, adsBtn, $<HTMLElement>('.div.fb')]) el.hidden = !fbArea;
  if (fbArea) {
    warmState = await getWarm();
    showWarm();
    showAds();
  }
  mount();
  void refreshVideos();
  void send<{ ok: boolean; active: boolean; device: string }>({ type: 'mobile-state' })
    .then((r) => setMobile(r.active, r.device))
    .catch(() => {});
  void send<{ ok: boolean; rate: number }>({ type: 'speed-get' })
    .then((r) => showRate(r.rate))
    .catch(() => {});
  // Pedido de redirecionamento que chegou antes da barra carregar.
  document.dispatchEvent(new CustomEvent('aio-dock-ready'));
}
