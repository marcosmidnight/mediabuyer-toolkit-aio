/**
 * Detecção de vídeos (background): observa as respostas de rede de cada aba
 * e guarda os candidatos (arquivos de vídeo, playlists HLS e manifestos DASH).
 */
import { browser } from 'wxt/browser';

export type MediaKind = 'file' | 'hls' | 'dash';

export interface MediaItem {
  key: string;
  tabId: number;
  url: string;
  kind: MediaKind;
  mime: string;
  size?: number;
  /** Faixa separada (ex.: Facebook/Instagram entregam vídeo e áudio em arquivos diferentes). */
  splitTrack?: boolean;
  detectedAt: number;
}

const byTab = new Map<number, Map<string, MediaItem>>();
const SKIP_HOSTS = [/(^|\.)googlevideo\.com$/]; // YouTube: fora do escopo
const SEGMENT_EXT = /\.(ts|m4s|m4f|aac|cmfv|cmfa|vtt|webvtt)$/i;
const FILE_EXT = /\.(mp4|m4v|webm|mov|mkv|ogv|mp3|m4a)$/i;
const RANGE_PARAMS = ['bytestart', 'byteend', 'range', 'start', 'end'];

/** Tira os parâmetros de pedaço (Range) para chegar ao arquivo inteiro. */
export function wholeFileUrl(raw: string): { url: string; hadRange: boolean } {
  try {
    const u = new URL(raw);
    let hadRange = false;
    for (const p of RANGE_PARAMS) {
      if (u.searchParams.has(p)) {
        u.searchParams.delete(p);
        hadRange = true;
      }
    }
    u.hash = '';
    return { url: u.href, hadRange };
  } catch {
    return { url: raw, hadRange: false };
  }
}

function header(headers: { name: string; value?: string }[] | undefined, name: string): string {
  return headers?.find((h) => h.name.toLowerCase() === name)?.value ?? '';
}

export function classify(url: string, contentType: string): MediaKind | null {
  let path = '';
  let host = '';
  try {
    const u = new URL(url);
    path = u.pathname.toLowerCase();
    host = u.hostname;
  } catch {
    return null;
  }
  if (SKIP_HOSTS.some((r) => r.test(host))) return null;
  const ct = contentType.split(';')[0].trim().toLowerCase();
  if (ct.includes('mpegurl') || path.endsWith('.m3u8')) return 'hls';
  if (ct === 'application/dash+xml' || path.endsWith('.mpd')) return 'dash';
  if (SEGMENT_EXT.test(path) || ct === 'video/mp2t' || ct === 'video/iso.segment') return null;
  if (ct.startsWith('video/') || ct.startsWith('audio/')) return 'file';
  if (FILE_EXT.test(path) && (ct === '' || ct === 'application/octet-stream' || ct === 'binary/octet-stream')) return 'file';
  return null;
}

function totalSize(headers: { name: string; value?: string }[] | undefined, status: number): number | undefined {
  const cr = header(headers, 'content-range'); // bytes 0-1023/123456
  const total = Number(cr.split('/')[1]);
  if (total) return total;
  const len = Number(header(headers, 'content-length'));
  return status === 200 && len ? len : undefined;
}

let saveTimer: ReturnType<typeof setTimeout> | undefined;
function persist() {
  if (!restored) return; // não sobrescreve o que ainda vai ser restaurado
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    const obj: Record<string, MediaItem[]> = {};
    byTab.forEach((m, t) => (obj[t] = [...m.values()]));
    browser.storage.session.set({ media: obj }).catch(() => {});
  }, 300);
}

function updateBadge(tabId: number) {
  const all = [...(byTab.get(tabId)?.values() ?? [])];
  // Faixas separadas (vídeo/áudio de várias qualidades) contam como um item só.
  const n = all.filter((i) => !i.splitTrack).length + (all.some((i) => i.splitTrack) ? 1 : 0);
  browser.action.setBadgeBackgroundColor({ tabId, color: '#3340F0' }).catch(() => {});
  browser.action.setBadgeText({ tabId, text: n ? String(n) : '' }).catch(() => {});
}

export function addMedia(tabId: number, rawUrl: string, kind: MediaKind, mime: string, size?: number) {
  const { url, hadRange } = wholeFileUrl(rawUrl);
  let tab = byTab.get(tabId);
  if (!tab) byTab.set(tabId, (tab = new Map()));
  const key = kind === 'file' ? url.split('?')[0] + (hadRange ? '' : `?${url.split('?')[1] ?? ''}`) : url;
  const prev = tab.get(key);
  if (prev) {
    if (size && (!prev.size || size > prev.size)) prev.size = size;
    return;
  }
  // Arquivo muito pequeno com tamanho conhecido: provavelmente som de interface ou anúncio.
  if (kind === 'file' && !hadRange && size !== undefined && size < 150_000) return;
  tab.set(key, { key, tabId, url, kind, mime, size, splitTrack: hadRange || undefined, detectedAt: Date.now() });
  persist();
  updateBadge(tabId);
  // A barra da página atualiza o botão de vídeo.
  browser.tabs.sendMessage(tabId, { type: 'aio-media-changed' }, { frameId: 0 }).catch(() => {});
}

/**
 * O service worker do MV3 dorme e acorda o tempo todo. O que já foi detectado fica
 * em storage.session; `ready` garante que nada é lido antes de ser restaurado.
 */
let restored = false;
let resolveReady!: () => void;
export const ready = new Promise<void>((r) => (resolveReady = r));

export async function getMedia(tabId: number): Promise<MediaItem[]> {
  await ready;
  return [...(byTab.get(tabId)?.values() ?? [])].sort((a, b) => a.detectedAt - b.detectedAt);
}

export function clearTab(tabId: number) {
  byTab.delete(tabId);
  persist();
  updateBadge(tabId);
}

/** Chamar de forma síncrona no início do background (listeners precisam existir já no despertar). */
export function startDetection() {
  browser.webRequest.onHeadersReceived.addListener(
    (d) => {
      if (d.tabId < 0 || d.statusCode >= 400) return undefined;
      const ct = header(d.responseHeaders, 'content-type');
      const kind = classify(d.url, ct);
      if (kind) addMedia(d.tabId, d.url, kind, ct, totalSize(d.responseHeaders, d.statusCode));
      return undefined;
    },
    { urls: ['<all_urls>'], types: ['media', 'xmlhttprequest', 'other', 'object', 'sub_frame', 'main_frame'] },
    ['responseHeaders'],
  );
  browser.tabs.onUpdated.addListener((tabId, info) => {
    if (info.status === 'loading' && info.url) clearTab(tabId);
  });
  browser.tabs.onRemoved.addListener((tabId) => clearTab(tabId));

  browser.storage.session
    .get('media')
    .then((r) => {
      const saved = (r.media as Record<string, MediaItem[]> | undefined) ?? {};
      // Junta com o que pode ter chegado enquanto restaurava (sem sobrescrever).
      for (const [t, items] of Object.entries(saved)) {
        const tab = byTab.get(Number(t)) ?? new Map<string, MediaItem>();
        for (const i of items) if (!tab.has(i.key)) tab.set(i.key, i);
        byTab.set(Number(t), tab);
      }
    })
    .catch(() => {})
    .finally(() => {
      restored = true;
      resolveReady();
      persist();
    });
}
