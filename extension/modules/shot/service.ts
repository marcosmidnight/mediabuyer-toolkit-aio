/**
 * Background: print da página. A página é rolada tela a tela (pelo script da barra) e cada tela
 * é capturada com captureVisibleTab; o documento offscreen costura tudo numa imagem.
 * Esse método não muda o tamanho da janela, então seções com altura de "tela cheia" saem certas.
 */
import { browser } from 'wxt/browser';
import { sanitizeSegment, siteFromUrl } from '@/core/naming';
import { getSettings } from '@/core/settings';
import { captureMobile, mobileState } from '@/modules/mobile/service';
import { ensureOffscreen, toOffscreen } from '@/modules/video/service';
import { t } from './i18n';

export interface ShotPrep {
  fullH: number;
  cssW: number;
  viewW: number;
  viewH: number;
  dpr: number;
  vvW: number;
  vvH: number;
  title: string;
}

const MIN_GAP = 550; // o Chrome aceita no máximo 2 capturas por segundo
const PIXEL_BUDGET = 120_000_000;
let lastCapture = 0;

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const toTab = <T>(tabId: number, msg: unknown) => browser.tabs.sendMessage(tabId, msg, { frameId: 0 }) as Promise<T>;

async function capture(windowId: number, format: 'png' | 'jpeg', tabId?: number): Promise<string> {
  if (tabId != null) {
    const viaEmulation = await captureMobile(tabId, format);
    if (viaEmulation) return viaEmulation;
  }
  for (let attempt = 0; ; attempt++) {
    const gap = Date.now() - lastCapture;
    if (gap < MIN_GAP) await wait(MIN_GAP - gap);
    lastCapture = Date.now();
    try {
      return await browser.tabs.captureVisibleTab(windowId, { format, quality: 92 });
    } catch (e) {
      if (attempt >= 3 || !/MAX_CAPTURE|quota|rate/i.test(String((e as Error).message))) throw e;
    }
  }
}

function stamp() {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}h${p(d.getMinutes())}`;
}

async function pathFor(pageUrl: string | undefined, title: string, ext: string, suffix = '') {
  const s = await getSettings();
  const segs = [s.baseFolder, t('folder'), siteFromUrl(pageUrl) || t('site'), `${stamp()} - ${title || t('page')}${suffix}`];
  return `${segs.map((x) => sanitizeSegment(x, 120)).join('/')}.${ext}`;
}

function waitDownload(id: number): Promise<void> {
  return new Promise((resolve) => {
    const l = (d: { id: number; state?: { current?: string } }) => {
      if (d.id === id && d.state?.current && d.state.current !== 'in_progress') {
        browser.downloads.onChanged.removeListener(l);
        resolve();
      }
    };
    browser.downloads.onChanged.addListener(l);
  });
}

export async function pageShot(tabId: number, mode: 'full' | 'visible'): Promise<{ files: string[] }> {
  const tab = await browser.tabs.get(tabId);
  if (!tab.active) throw new Error(t('tabNotVisible'));
  const s = await getSettings();
  const ext = s.shotFormat === 'jpg' ? 'jpg' : 'png';
  const prep = await toTab<ShotPrep>(tabId, { type: 'shot-prepare', mode });
  if ((await mobileState(tabId)).active) {
    // Janela mobile: a captura é da tela emulada, que é a área visível.
    prep.viewW = prep.cssW = Math.round(prep.vvW);
    prep.viewH = Math.round(prep.vvH);
  }
  try {
    if (mode === 'visible' || prep.fullH <= prep.viewH + 2) {
      await wait(150);
      const dataUrl = await capture(tab.windowId, ext === 'jpg' ? 'jpeg' : 'png', tabId);
      const filename = await pathFor(tab.url, prep.title, ext);
      await browser.downloads.download({ url: dataUrl, filename, conflictAction: 'uniquify', saveAs: false });
      return { files: [filename] };
    }

    const ys: number[] = [];
    for (let y = 0; y < prep.fullH; y += prep.viewH) ys.push(Math.min(y, prep.fullH - prep.viewH));
    const area = prep.cssW * prep.fullH;
    // Até 16 mil px de altura sai num arquivo só (reduz um pouco a nitidez em tela retina, se precisar).
    const outScale = Math.max(1, Math.min(prep.dpr, Math.sqrt(PIXEL_BUDGET / area), 16000 / prep.fullH));
    const id = crypto.randomUUID();
    await ensureOffscreen();
    await toOffscreen({ target: 'offscreen', type: 'shot-start', id, cssW: prep.cssW, cssH: prep.fullH, outScale, format: s.shotFormat, quality: s.jpgQuality });
    for (let i = 0; i < ys.length; i++) {
      const y = await toTab<number>(tabId, { type: 'shot-scroll', y: ys[i], index: i });
      void toTab(tabId, { type: 'aio-shot-progress', done: i, total: ys.length }).catch(() => {});
      const dataUrl = await capture(tab.windowId, 'png', tabId);
      const r = (await toOffscreen({ target: 'offscreen', type: 'shot-tile', id, dataUrl, y, viewW: prep.viewW, viewH: prep.viewH })) as { ok: boolean; error?: string };
      if (!r?.ok) throw new Error(r?.error ?? t('buildFailed'));
    }
    void toTab(tabId, { type: 'aio-shot-progress', done: ys.length, total: ys.length, phase: 'montando' }).catch(() => {});
    const r = (await toOffscreen({ target: 'offscreen', type: 'shot-finish', id })) as { ok: boolean; urls?: string[]; error?: string };
    if (!r?.ok || !r.urls?.length) throw new Error(r?.error ?? t('saveFailed'));
    const files: string[] = [];
    for (let i = 0; i < r.urls.length; i++) {
      const filename = await pathFor(tab.url, prep.title, ext, r.urls.length > 1 ? t('part', { i: i + 1, n: r.urls.length }) : '');
      const dl = await browser.downloads.download({ url: r.urls[i], filename, conflictAction: 'uniquify', saveAs: false });
      files.push(filename);
      void waitDownload(dl).then(() => toOffscreen({ target: 'offscreen', type: 'revoke', blobUrl: r.urls![i] }).catch(() => {}));
    }
    return { files };
  } finally {
    await toTab(tabId, { type: 'shot-restore' }).catch(() => {});
  }
}
