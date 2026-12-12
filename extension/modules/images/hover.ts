/**
 * Botões sobre cada imagem/vídeo da página: [baixar rápido] [menu de opções].
 * Baixar rápido = mídia na maior qualidade disponível (com o ID do anúncio na Biblioteca).
 */
import { browser } from 'wxt/browser';
import { send, type ImageFormat } from '@/core/messages';
import { getSettings, isSiteBlocked, onSettingsChanged } from '@/core/settings';
import { ensureFont, icon, SHADOW_BASE, type IconName } from '@/core/ui';
import { adDataLine, igContext, igPathBase, postUrl, type IgContext } from '@/modules/instagram/context';
import { ttContext } from '@/modules/tiktok/context';
import { ttPathBase, type TtItem } from '@/modules/tiktok/parse';
import type { VideoJob } from '@/modules/video/types';
import { vturbPlayer } from '@/modules/video/vturb-page';
import { findImageAt, type ImageHit } from './detect';
import { t } from './i18n';

const CSS = `${SHADOW_BASE}
/* Botão sobre imagens e vídeos. Só layout; menu e aviso vêm de core/design/components.css. */
.pill { position: fixed; display: flex; height: 34px; padding: 3px; gap: 2px; border-radius: var(--r-pill);
  opacity: 0; transform: translateY(4px) scale(.98); pointer-events: none;
  transition: opacity var(--t) var(--ease), transform var(--t) var(--ease); }
.pill.show { opacity: 1; transform: none; pointer-events: auto; }
.pill button { display: grid; place-items: center; height: 28px; border: 0; border-radius: var(--r-pill); background: transparent; color: var(--ink);
  transition: background var(--t) var(--ease), color var(--t) var(--ease); }
.pill .quick { width: 34px; background: var(--blue); color: var(--on-blue); }
.pill .quick:hover { background: var(--blue-hover); }
.pill .opts { width: 26px; color: var(--ink-2); }
.pill .opts:hover, .pill .opts.on { background: var(--hover); color: var(--ink); }
.pill button:focus-visible { outline: 2px solid var(--blue-text); outline-offset: 1px; }
.pill .ic { width: 16px; height: 16px; }
.pill .opts .ic { width: 14px; height: 14px; }
.menu { position: fixed; min-width: 236px; max-width: 300px; }
/* cabeçalho do menu: descreve a mídia (site, autor, tamanho), não é rótulo de seção */
.menu .head { padding: 6px 10px 8px; color: var(--ink-2); font-size: var(--fs-sm); font-weight: 500; letter-spacing: 0; text-transform: none; }
.toast { position: fixed; right: 16px; bottom: 16px; width: auto; max-width: 380px; }
`;

type Action = ImageFormat | 'copy' | 'link' | 'open' | 'video' | 'frame' | 'ad-video' | 'ig-item' | 'ig-all' | 'ig-ad' | 'ig-link' | `ig-${ImageFormat}` | `stream:${string}` | 'tt-video';

interface MenuEntry {
  action: Action;
  label: string;
  icon: IconName;
  hint?: string;
}

const imageMenu = (): (MenuEntry | 'sep')[] => [
  { action: 'original', label: t('original'), icon: 'download', hint: t('originalHint') },
  { action: 'png', label: t('asPng'), icon: 'image' },
  { action: 'jpg', label: t('asJpg'), icon: 'image' },
  { action: 'webp', label: t('asWebp'), icon: 'image' },
  'sep',
  { action: 'copy', label: t('copyImage'), icon: 'copy' },
  { action: 'link', label: t('copyLink'), icon: 'link' },
  { action: 'open', label: t('openNewTab'), icon: 'external' },
];

interface StreamOption {
  key: string;
  label: string;
  blocked: boolean;
  note: string;
}

export async function startImageHover(): Promise<void> {
  let settings = await getSettings();
  onSettingsChanged((s) => {
    settings = s;
    if (!active()) hideAll();
  });
  const active = () => settings.hoverEnabled && !isSiteBlocked(settings, location.hostname);
  ensureFont((p) => browser.runtime.getURL(p as '/'));

  const host = document.createElement('aio-hover-root');
  host.style.cssText = 'all:initial;position:fixed;top:0;left:0;width:0;height:0;z-index:2147483647;';
  const root = host.attachShadow({ mode: 'closed' });
  root.innerHTML = `<style>${CSS}</style>
    <div class="pill float">
      <button class="quick" type="button" title="${t('quickTitle')}">${icon('download')}</button>
      <button class="opts" type="button" title="${t('optsTitle')}" aria-haspopup="menu">${icon('chevron')}</button>
    </div>
    <div class="menu float" role="menu" hidden></div>
    <div class="toast float" role="status" hidden></div>`;
  const pill = root.querySelector('.pill') as HTMLDivElement;
  const quickBtn = root.querySelector('.quick') as HTMLButtonElement;
  const optsBtn = root.querySelector('.opts') as HTMLButtonElement;
  const menu = root.querySelector('.menu') as HTMLDivElement;
  const toastEl = root.querySelector('.toast') as HTMLDivElement;
  const mount = () => {
    if (!host.isConnected) document.documentElement.appendChild(host);
  };
  mount();

  let current: ImageHit | null = null;
  let menuOpen = false;
  let hideTimer: number | undefined;
  let toastTimer: number | undefined;

  // ---------- posição ----------
  function place() {
    if (!current) return;
    const r = current.el.getBoundingClientRect();
    if (r.width === 0 || r.bottom < 0 || r.top > innerHeight) return hideAll();
    const w = pill.offsetWidth || 70;
    const top = Math.min(Math.max(r.top, 0) + 8, Math.min(r.bottom, innerHeight) - 42);
    const left = Math.max(Math.min(r.right, innerWidth) - w - 8, Math.max(r.left, 0) + 4);
    pill.style.top = `${top}px`;
    pill.style.left = `${left}px`;
    if (menuOpen) placeMenu();
  }

  function placeMenu() {
    const b = pill.getBoundingClientRect();
    const mw = menu.offsetWidth || 240;
    const mh = menu.offsetHeight || 300;
    let top = b.bottom + 6;
    if (top + mh > innerHeight - 8) top = Math.max(8, b.top - mh - 6);
    menu.style.top = `${top}px`;
    menu.style.left = `${Math.min(Math.max(8, b.right - mw), innerWidth - mw - 8)}px`;
  }

  function show() {
    clearTimeout(hideTimer);
    pill.classList.add('show');
  }
  function scheduleHide() {
    if (menuOpen) return;
    clearTimeout(hideTimer);
    hideTimer = window.setTimeout(hideAll, 250);
  }
  function hideAll() {
    closeMenu();
    pill.classList.remove('show');
    current = null;
  }

  // ---------- avisos ----------
  function toast(text: string, kind: 'info' | 'ok' | 'err' = 'info', progress?: number | null) {
    const ic: IconName = kind === 'err' ? 'alert' : kind === 'ok' ? 'check' : 'download';
    toastEl.className = `toast float ${kind}`;
    toastEl.innerHTML = `${icon(ic)}<div class="body"><div></div>${progress !== undefined ? `<div class="track ${progress === null ? 'indet' : 'live'}"><i class="fill"></i></div>` : ''}</div>`;
    (toastEl.querySelector('.body > div') as HTMLElement).textContent = text;
    const fill = toastEl.querySelector<HTMLElement>('.track .fill');
    if (fill && progress != null) fill.style.width = `${Math.round(progress * 100)}%`;
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => (toastEl.hidden = true), kind === 'err' ? 6000 : progress !== undefined ? 15000 : 3000);
  }

  // ---------- anúncio da Biblioteca (cartões marcados pelo adlib.content) ----------
  const adIdOf = (el: Element) => (el.closest('[data-aio-ad-id]') as HTMLElement | null)?.dataset.aioAdId;

  function adDownload(adId: string, kind: 'video' | 'image', url: string, format: ImageFormat): Promise<string> {
    return new Promise((resolve, reject) => {
      let answered = false;
      document.dispatchEvent(
        new CustomEvent('aio-ad-media', {
          detail: {
            adId,
            kind,
            url,
            format,
            done: (r: { ok: boolean; message: string }) => {
              answered = true;
              if (r.ok) resolve(r.message);
              else reject(new Error(r.message));
            },
          },
        }),
      );
      setTimeout(() => !answered && reject(new Error(t('adDataNotLoaded'))), 20000);
    });
  }

  // ---------- menu ----------
  function addItem(e: MenuEntry, hit: ImageHit, dim = false, title = '') {
    const b = document.createElement('button');
    b.className = dim ? 'item dim' : 'item';
    b.type = 'button';
    b.setAttribute('role', 'menuitem');
    if (title) b.title = title;
    b.innerHTML = `${icon(e.icon)}<span></span>${e.hint ? '<small></small>' : ''}`;
    (b.querySelector('span') as HTMLElement).textContent = e.label;
    if (e.hint) (b.querySelector('small') as HTMLElement).textContent = e.hint;
    b.addEventListener('click', (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      if (dim) return;
      closeMenu();
      void run(e.action, hit);
    });
    menu.appendChild(b);
  }
  const sep = () => menu.appendChild(Object.assign(document.createElement('div'), { className: 'sep' }));
  const note = (t: string) => menu.appendChild(Object.assign(document.createElement('div'), { className: 'note', textContent: t }));

  /** Fluxos que a extensão detectou na rede desta aba, cada um já na maior qualidade. */
  async function appendStreams(hit: ImageHit) {
    const loading = note(t('searchingStreams'));
    placeMenu();
    try {
      const r = await send<{ ok: boolean; items: StreamOption[] }>({ type: 'video-list-self' });
      loading.remove();
      if (!menuOpen || current !== hit) return;
      if (!r.items.length) note(t('noStreams'));
      else {
        sep();
        for (const it of r.items.slice(0, 8)) addItem({ action: `stream:${it.key}`, label: it.label, icon: 'video', hint: it.blocked ? t('blocked') : undefined }, hit, it.blocked, it.note);
      }
      placeMenu();
    } catch {
      loading.remove();
    }
  }

  function openMenu() {
    if (!current) return;
    const hit = current;
    const adId = adIdOf(hit.el);
    menu.innerHTML = '';
    let file = hit.url;
    try {
      file =
        hit.kind === 'video' && (!hit.url || hit.url.startsWith('blob:'))
          ? t('streamingVideo')
          : hit.url.startsWith('data:')
            ? t('embeddedImage')
            : decodeURIComponent(new URL(hit.url).pathname.split('/').pop() || hit.url);
    } catch {
      /* mantém a URL */
    }
    const dims = hit.naturalWidth ? `${hit.naturalWidth} × ${hit.naturalHeight}` : '';
    const ig = igContext(hit.el);
    if (ig) return openIgMenu(hit, ig);
    const tt = hit.kind === 'video' ? ttContext(hit.el) : undefined;
    if (tt) {
      const h = Object.assign(document.createElement('div'), { className: 'head num' });
      h.textContent = `TikTok${tt.author ? ` · @${tt.author}` : ''} · ${tt.quality}`;
      menu.appendChild(h);
      menu.hidden = false;
      menuOpen = true;
      optsBtn.classList.add('on');
      addItem({ action: 'tt-video', label: t('ttNoWatermark'), icon: 'video', hint: tt.quality }, hit);
      if (hit.el instanceof HTMLVideoElement) addItem({ action: 'frame', label: t('currentFrame'), icon: 'frame', hint: 'PNG' }, hit);
      placeMenu();
      return;
    }
    const head = Object.assign(document.createElement('div'), { className: 'head num' });
    head.textContent = adId
      ? `${t('adHead', { id: adId })}${dims ? ` · ${dims}` : ''}`
      : hit.kind === 'video' && vturbPlayer(hit.el)
        ? t('vslHead')
        : [dims, file].filter(Boolean).join(' · ');
    menu.appendChild(head);
    menu.hidden = false;
    menuOpen = true;
    optsBtn.classList.add('on');

    if (hit.kind === 'video') {
      if (adId) addItem({ action: 'ad-video', label: t('adVideo'), icon: 'video', hint: 'HD' }, hit);
      else addItem({ action: 'video', label: t('video'), icon: 'video', hint: t('bestQuality') }, hit);
      if (hit.el instanceof HTMLVideoElement) addItem({ action: 'frame', label: t('currentFrame'), icon: 'frame', hint: 'PNG' }, hit);
      if (!adId) void appendStreams(hit);
    } else {
      for (const it of imageMenu()) {
        if (it === 'sep') sep();
        else addItem(it, hit);
      }
    }
    placeMenu();
  }

  /** Instagram: os dados do post dão a maior resolução, o carrossel inteiro e os dados do anúncio. */
  function openIgMenu(hit: ImageHit, ig: IgContext) {
    const { post, index } = ig;
    const item = post.items[index];
    const n = post.items.length;
    const head = Object.assign(document.createElement('div'), { className: 'head num' });
    head.textContent = `@${post.username}${n > 1 ? ` · ${t('igSlide', { i: index + 1, n })}` : ''}${post.adId ? ` · ${t('igAd')}` : ''}`;
    menu.appendChild(head);
    menu.hidden = false;
    menuOpen = true;
    optsBtn.classList.add('on');
    addItem({ action: 'ig-item', label: item.kind === 'video' ? t('thisVideo') : t('thisImage'), icon: item.kind === 'video' ? 'video' : 'download', hint: item.width ? `${item.width} × ${item.height}` : undefined }, hit);
    if (n > 1) addItem({ action: 'ig-all', label: t('wholeCarousel'), icon: 'layers', hint: t('mediaCount', { n }) }, hit);
    if (post.adId) addItem({ action: 'ig-ad', label: t('copyAdData'), icon: 'table' }, hit);
    addItem({ action: 'ig-link', label: t('copyPostLink'), icon: 'link' }, hit);
    sep();
    if (item.kind === 'image') {
      addItem({ action: 'ig-png', label: t('asPng'), icon: 'image' }, hit);
      addItem({ action: 'ig-jpg', label: t('asJpg'), icon: 'image' }, hit);
      addItem({ action: 'ig-webp', label: t('asWebp'), icon: 'image' }, hit);
    } else addItem({ action: 'frame', label: t('currentFrame'), icon: 'frame', hint: 'PNG' }, hit);
    placeMenu();
  }

  const igExt = (kind: 'image' | 'video', url: string) => (kind === 'video' ? 'mp4' : /\.(png|webp|heic)(\?|$)/i.exec(url)?.[1]?.toLowerCase() ?? 'jpg');

  async function runIg(action: Action, ig: IgContext) {
    const { post, index } = ig;
    const item = post.items[index];
    switch (action) {
      case 'ig-item':
      case 'ig-all': {
        const list = action === 'ig-all' ? post.items.map((m, i) => ({ m, i })) : [{ m: item, i: index }];
        toast(list.length > 1 ? t('downloadingN', { n: list.length }) : t('downloading'));
        const r = await send<{ ok: boolean; files: string[] }>({
          type: 'download-files',
          files: list.map(({ m, i }) => ({ url: m.url, pathBase: igPathBase(post, i), ext: igExt(m.kind, m.url) })),
        });
        toast(r.files.length > 1 ? t('filesSaved', { n: r.files.length, folder: r.files[0].replace(/\/[^/]*$/, '') }) : t('savedTo', { file: r.files[0] }), 'ok');
        return;
      }
      case 'ig-ad': {
        toast(t('fetchingAdLinks'), 'info', null);
        // O texto chega depois, mas o ClipboardItem com Promise mantém a permissão do clique.
        let line = '';
        const text = (async () => {
          const d = await send<{ ok: boolean; library: string; landing: string }>({ type: 'ig-ad-data', adId: post.adId, adLink: post.adLink });
          line = adDataLine(post, d);
          return new Blob([line], { type: 'text/plain' });
        })();
        await navigator.clipboard.write([new ClipboardItem({ 'text/plain': text })]);
        const missing = line.split('\t').filter((x, i) => i !== 3 && x === 'X').length;
        toast(missing ? t('adDataMissing', { n: missing }) : t('adDataCopied'), 'ok');
        return;
      }
      case 'ig-link':
        await navigator.clipboard.writeText(postUrl(post));
        toast(t('postLinkCopied'), 'ok');
        return;
      default: {
        const format = action.slice(3) as ImageFormat;
        toast(t('downloading'));
        const r = await send<{ ok: boolean; filename?: string }>({ type: 'download-image', url: item.url, format, pageUrl: location.href, pathBase: igPathBase(post, index) });
        toast(t('savedTo', { file: r.filename ?? '' }), 'ok');
      }
    }
  }

  function closeMenu() {
    menu.hidden = true;
    menuOpen = false;
    optsBtn.classList.remove('on');
  }

  // ---------- ações ----------
  async function pageBlobAsDataUrl(url: string): Promise<string | undefined> {
    if (!url.startsWith('blob:')) return undefined;
    const blob = await (await fetch(url)).blob();
    return new Promise((res, rej) => {
      const fr = new FileReader();
      fr.onload = () => res(fr.result as string);
      fr.onerror = () => rej(fr.error);
      fr.readAsDataURL(blob);
    });
  }

  async function downloadTikTok(tt: TtItem) {
    await send({ type: 'tt-download', urls: tt.urls, pathBase: ttPathBase(tt), label: tt.desc.slice(0, 60) || `TikTok ${tt.id}` });
    toast(t('ttDownloading', { quality: tt.quality }), 'info', null);
  }

  /** Download rápido: a mídia sob o mouse na maior qualidade disponível. */
  function quick(hit: ImageHit) {
    if (igContext(hit.el)) return run('ig-item', hit);
    if (hit.kind === 'video' && ttContext(hit.el)) return run('tt-video', hit);
    if (hit.kind === 'video') return run(adIdOf(hit.el) ? 'ad-video' : 'video', hit);
    return run('original', hit);
  }

  async function run(action: Action, hit: ImageHit) {
    try {
      const adId = adIdOf(hit.el);
      if (action.startsWith('ig-')) {
        const ig = igContext(hit.el);
        if (!ig) throw new Error(t('igNoData'));
        return await runIg(action, ig);
      }
      if (action === 'tt-video') {
        const tt = ttContext(hit.el);
        if (!tt) throw new Error(t('ttNoData'));
        await downloadTikTok(tt);
        return;
      }
      if (action.startsWith('stream:')) {
        await send({ type: 'video-download-self', key: action.slice(7) });
        toast(t('downloadingBestVideo'), 'info', null);
        return;
      }
      switch (action) {
        case 'ad-video':
          toast(t('downloadingAdVideo'), 'info', null);
          toast(await adDownload(adId!, 'video', '', 'original'), 'ok');
          break;
        case 'original':
        case 'png':
        case 'jpg':
        case 'webp': {
          toast(t('downloading'));
          if (adId) {
            toast(await adDownload(adId, 'image', hit.url, action), 'ok');
            break;
          }
          const r = await send<{ ok: boolean; filename?: string }>({
            type: 'download-image',
            url: hit.url,
            dataUrl: await pageBlobAsDataUrl(hit.url),
            format: action,
            pageUrl: location.href,
          });
          toast(t('savedTo', { file: r.filename ?? '' }), 'ok');
          break;
        }
        case 'copy': {
          if (!navigator.clipboard || typeof ClipboardItem === 'undefined') throw new Error(t('clipboardUnavailable'));
          const pngBlob = (async () => {
            const r = await send<{ ok: boolean; dataUrl: string }>({ type: 'image-as-png', url: hit.url, dataUrl: await pageBlobAsDataUrl(hit.url) });
            return (await fetch(r.dataUrl)).blob();
          })();
          await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob })]);
          toast(t('imageCopied'), 'ok');
          break;
        }
        case 'video': {
          const v = hit.el instanceof HTMLVideoElement ? hit.el : undefined;
          const player = vturbPlayer(hit.el);
          await send({ type: 'video-download-best', src: v ? v.currentSrc || v.src : undefined, player });
          toast(player ? t('downloadingVsl') : t('downloadingBestVideo'), 'info', null);
          break;
        }
        case 'frame': {
          const v = hit.el as HTMLVideoElement;
          if (!v.videoWidth) throw new Error(t('noFrameYet'));
          const c = document.createElement('canvas');
          c.width = v.videoWidth;
          c.height = v.videoHeight;
          c.getContext('2d')!.drawImage(v, 0, 0);
          let dataUrl: string;
          try {
            dataUrl = c.toDataURL('image/png');
          } catch {
            throw new Error(t('frameProtected'));
          }
          const r = await send<{ ok: boolean; filename?: string }>({
            type: 'download-image',
            url: `${t('frameFile')}.png`,
            dataUrl,
            format: 'original',
            pageUrl: location.href,
            pathBase: adId ? `${t('adsFolder')}/${t('framesFolder')}/${adId}_${Math.round(v.currentTime)}s` : undefined,
          });
          toast(t('savedTo', { file: r.filename ?? '' }), 'ok');
          break;
        }
        case 'link':
          await navigator.clipboard.writeText(hit.url);
          toast(t('linkCopied'), 'ok');
          break;
        case 'open':
          await send({ type: 'open-tab', url: hit.url });
          break;
      }
    } catch (e) {
      toast((e as Error).message, 'err');
    }
  }

  // ---------- progresso dos vídeos desta aba ----------
  if (window === window.top) {
    const FINAL = ['concluido', 'erro', 'cancelado'];
    const shown = new Set<string>();
    browser.runtime.onMessage.addListener((msg: { type?: string; jobs?: VideoJob[] }) => {
      if (msg?.type !== 'aio-video-jobs' || !msg.jobs) return;
      const running = msg.jobs.filter((j) => !FINAL.includes(j.phase));
      const ended = msg.jobs.filter((j) => shown.has(j.id) && FINAL.includes(j.phase));
      for (const j of running) shown.add(j.id);
      for (const j of ended) {
        shown.delete(j.id);
        if (j.phase === 'concluido') toast(t('videoSaved', { file: j.filename }), 'ok');
        else toast(`${t('videoEnded', { phase: t(`phase_${j.phase}`) })}${j.error ? `: ${j.error}` : ''}`, 'err');
      }
      if (running.length && !ended.length) {
        const j = running[0];
        const pct = j.total ? j.done / j.total : null;
        const more = running.length > 1 ? ` (+${running.length - 1})` : '';
        toast(`${t('downloadingVideo', { more, phase: t(`phase_${j.phase}`) })}${pct != null ? ` ${Math.round(pct * 100)}%` : ''} · ${(j.bytes / 1048576).toFixed(1)} MB`, 'info', pct);
      }
    });
  }

  // ---------- eventos ----------
  let lastX = 0;
  let lastY = 0;
  let pending = false;

  function onMove() {
    pending = false;
    if (menuOpen || !active()) return;
    mount();
    const stack = document.elementsFromPoint(lastX, lastY);
    if (stack[0] === host) return show();
    const hit = findImageAt(stack, settings.minSize);
    if (!hit) return scheduleHide();
    if (!current || current.el !== hit.el || current.url !== hit.url) current = hit;
    place();
    show();
  }

  document.addEventListener(
    'mousemove',
    (e) => {
      lastX = e.clientX;
      lastY = e.clientY;
      if (!pending) {
        pending = true;
        requestAnimationFrame(onMove);
      }
    },
    { capture: true, passive: true },
  );
  addEventListener('scroll', () => current && place(), { capture: true, passive: true });
  addEventListener('resize', () => current && place(), { passive: true });
  document.documentElement.addEventListener('mouseleave', scheduleHide);

  quickBtn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    closeMenu();
    if (current) void quick(current);
  });
  optsBtn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (menuOpen) closeMenu();
    else openMenu();
  });
  // O clique não deve chegar ao site (ex.: abrir um lightbox por baixo).
  for (const t of ['mousedown', 'mouseup', 'pointerdown', 'pointerup']) host.addEventListener(t, (e) => e.stopPropagation());

  const dismiss = () => {
    closeMenu();
    scheduleHide();
  };
  document.addEventListener('mousedown', (e) => {
    if (menuOpen && !e.composedPath().includes(host)) dismiss();
  }, true);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && menuOpen) dismiss();
  }, true);
}
