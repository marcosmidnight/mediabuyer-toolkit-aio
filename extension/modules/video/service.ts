/** Lado do background: lista vídeos da aba e coordena os downloads. */
import { browser } from 'wxt/browser';
import { buildPath, extFromMime, extFromUrl, sanitizeSegment, siteFromUrl } from '@/core/naming';
import { getLang } from '@/core/i18n';
import { getSettings } from '@/core/settings';
import { getMedia, type MediaItem } from './detect';
import { describeVariant, parsePlaylist, type HlsMaster } from './hls';
import { probeTracks } from './mp4';
import { addRefererRule, removeRefererRule } from './referer';
import { isVturbMedia, vturbMaster, vturbVideoId } from './vturb';
import { t } from './i18n';
import type { DashSummary, FromOffscreen, JobSpec, MediaView, OffscreenMsg, VideoJob } from './types';

interface JobRecord extends VideoJob {
  ruleId?: number;
  /** Aba de origem: recebe o progresso dentro da própria página. */
  tabId?: number;
}
const jobs = new Map<string, JobRecord>();

const strip = ({ ruleId: _r, tabId: _t, ...j }: JobRecord): VideoJob => j;

function broadcastJobs() {
  const all = [...jobs.values()];
  browser.runtime.sendMessage({ type: 'video-jobs', jobs: all.map(strip) }).catch(() => {});
  const tabs = new Set(all.map((j) => j.tabId).filter((t): t is number => t != null));
  for (const t of tabs) {
    const mine = all.filter((j) => j.tabId === t).map(strip);
    browser.tabs.sendMessage(t, { type: 'aio-video-jobs', jobs: mine }, { frameId: 0 }).catch(() => {});
  }
}

const FINAL = ['concluido', 'erro', 'cancelado'];

function updateJob(patch: Partial<VideoJob> & { id: string }) {
  const j = jobs.get(patch.id);
  if (!j) return;
  Object.assign(j, patch);
  if (FINAL.includes(j.phase) && j.ruleId != null) {
    void removeRefererRule(j.ruleId);
    j.ruleId = undefined;
  }
  broadcastJobs();
}

export const getJobs = (): VideoJob[] => [...jobs.values()].map(strip);

// ---------- offscreen ----------
let creating: Promise<void> | undefined;
export async function ensureOffscreen() {
  const url = browser.runtime.getURL('/offscreen.html');
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const ctxs = await (browser.runtime as any).getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'], documentUrls: [url] });
  if (ctxs.length) return;
  creating ??= browser.offscreen
    .createDocument({ url, reasons: ['BLOBS', 'DOM_PARSER'], justification: 'Ler manifestos DASH, juntar trechos de vídeo em MP4 e montar prints de página inteira' })
    .finally(() => (creating = undefined));
  await creating;
}

export const toOffscreen = (m: OffscreenMsg) => browser.runtime.sendMessage(m);

// ---------- inspeção (com cache) ----------
const cache = new Map<string, Promise<unknown>>();
function cached<T>(key: string, fn: () => Promise<T>): Promise<T> {
  let p = cache.get(key) as Promise<T> | undefined;
  if (!p) {
    p = fn();
    cache.set(key, p);
    p.catch(() => cache.delete(key));
    if (cache.size > 300) cache.delete(cache.keys().next().value!);
  }
  return p;
}

async function loadHlsMaster(url: string) {
  const r = await fetch(url, { credentials: 'include' });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return parsePlaylist(await r.text(), r.url || url);
}

/** Áudio separado de uma qualidade HLS (o DEFAULT do grupo, ou o primeiro). */
function hlsAudioFor(master: HlsMaster, variantUrl: string): string | undefined {
  const v = master.variants.find((x) => x.url === variantUrl);
  if (!v?.audioGroup) return undefined;
  const group = master.audio.filter((a) => a.groupId === v.audioGroup && a.url);
  return (group.find((a) => a.isDefault) ?? group[0])?.url;
}

async function inspectHls(item: MediaItem): Promise<Partial<MediaView>> {
  try {
    const pl = await cached(`hls:${item.url}`, () => loadHlsMaster(item.url));
    if (pl.kind === 'master') {
      // Duração: vem da playlist da melhor qualidade (útil para reconhecer a VSL na lista).
      const best = pl.variants[0] ? await cached(`hls:${pl.variants[0].url}`, () => loadHlsMaster(pl.variants[0].url)).catch(() => undefined) : undefined;
      return {
        duration: best?.kind === 'media' ? best.duration : undefined,
        variants: pl.variants.map((v) => ({ value: v.url, label: describeVariant(v) })),
        mergesAudio: pl.variants.some((v) => !!hlsAudioFor(pl, v.url)),
      };
    }
    return {
      duration: pl.duration,
      isLive: pl.isLive,
      blocked: pl.isLive || pl.encryption === 'drm',
      note: pl.isLive ? t('liveUnsupported') : pl.encryption === 'drm' ? t('drmProtected') : undefined,
    };
  } catch (e) {
    return { note: t('cantReadPlaylist', { msg: (e as Error).message }) };
  }
}

async function inspectDash(item: MediaItem): Promise<Partial<MediaView>> {
  try {
    const s = await cached(`dash:${item.url}`, async () => {
      await ensureOffscreen();
      const r = (await toOffscreen({ target: 'offscreen', type: 'inspect-dash', url: item.url, lang: getLang() })) as { ok: boolean; summary?: DashSummary; error?: string };
      if (!r?.ok || !r.summary) throw new Error(r?.error ?? t('noResponse'));
      return r.summary;
    });
    const note = s.drm
      ? t('drmProtected')
      : s.isLive
        ? t('liveUnsupported')
        : s.videos.every((v) => v.webm) && s.videos.length
          ? t('dashWebmUnsupported')
          : s.multiPeriod
            ? t('multiPeriod')
            : undefined;
    return {
      duration: s.duration,
      isLive: s.isLive,
      blocked: s.drm || s.isLive || (s.videos.length > 0 && s.videos.every((v) => v.webm)),
      variants: s.videos.map((v) => ({ value: v.id, label: v.label, disabled: v.webm })),
      mergesAudio: s.videos.length > 0 && s.audios.some((a) => !a.webm),
      note,
    };
  } catch (e) {
    return { note: t('cantReadManifest', { msg: (e as Error).message }) };
  }
}

/** Lê só o começo de um arquivo (para descobrir se é faixa de vídeo ou de áudio). */
async function readHead(url: string, max = 256 * 1024): Promise<Uint8Array> {
  const r = await fetch(url, { headers: { Range: `bytes=0-${max - 1}` }, credentials: 'include' });
  if (!r.ok || !r.body) throw new Error(`HTTP ${r.status}`);
  const reader = r.body.getReader();
  const chunks: Uint8Array[] = [];
  let n = 0;
  while (n < max) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    n += value.byteLength;
  }
  void reader.cancel().catch(() => {});
  const out = new Uint8Array(n);
  let o = 0;
  for (const c of chunks) {
    out.set(c, o);
    o += c.byteLength;
  }
  return out;
}

/** O Facebook/Instagram identifica o vídeo no parâmetro efg (JSON em base64). */
function assetIdOf(url: string): string | undefined {
  try {
    const efg = new URL(url).searchParams.get('efg');
    if (!efg) return undefined;
    const json = JSON.parse(atob(efg.replace(/-/g, '+').replace(/_/g, '/')));
    return json.xpv_asset_id != null ? String(json.xpv_asset_id) : undefined;
  } catch {
    return undefined;
  }
}

interface SplitInfo {
  item: MediaItem;
  kind: 'video' | 'audio' | 'unknown';
  height?: number;
  asset?: string;
}

async function probeSplit(item: MediaItem): Promise<SplitInfo> {
  const asset = assetIdOf(item.url);
  try {
    const head = await cached(`head:${item.url}`, () => readHead(item.url));
    const { tracks } = probeTracks(head);
    const t = tracks[0];
    const kind = t?.handler === 'vide' ? 'video' : t?.handler === 'soun' ? 'audio' : 'unknown';
    return { item, kind, height: t?.height, asset };
  } catch {
    return { item, kind: item.mime.startsWith('audio/') ? 'audio' : 'unknown', asset };
  }
}

/** Agrupa faixas separadas por vídeo: qualidades de vídeo + o melhor áudio. */
function groupSplits(infos: SplitInfo[]): MediaView[] {
  const groups = new Map<string, SplitInfo[]>();
  // Sem identificador do vídeo: só dá para parear com segurança se houver um único áudio.
  const loneAudio = infos.filter((i) => i.kind === 'audio' && !i.asset).length === 1;
  for (const i of infos) {
    const key = i.asset ?? (loneAudio ? 'único' : `solto:${i.item.key}`);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(i);
  }
  const views: MediaView[] = [];
  for (const [key, members] of groups) {
    const videos = members.filter((m) => m.kind !== 'audio').sort((a, b) => (b.height ?? 0) - (a.height ?? 0) || (b.item.size ?? 0) - (a.item.size ?? 0));
    const audio = members.filter((m) => m.kind === 'audio').sort((a, b) => (b.item.size ?? 0) - (a.item.size ?? 0))[0];
    if (!videos.length) continue; // só áudio: não vale como vídeo
    const first = videos[0].item;
    views.push({
      ...first,
      key: `split:${key}`,
      kind: 'split',
      size: (first.size ?? 0) + (audio?.item.size ?? 0) || undefined,
      variants: videos.map((v) => ({ value: v.item.url, label: v.height ? `${v.height}p` : `${Math.round((v.item.size ?? 0) / 1048576)} MB` })),
      mergesAudio: !!audio,
      note: audio ? undefined : t('audioNotFound'),
    });
  }
  return views;
}

export async function listVideos(tabId: number): Promise<MediaView[]> {
  const items = await getMedia(tabId);
  if (!items.length) return [];
  // Ler playlists/cabeçalhos também precisa parecer vir da página em CDNs exigentes.
  const tab = await browser.tabs.get(tabId).catch(() => undefined);
  const rule = await addRefererRule(tab?.url, items.map((i) => i.url)).catch(() => undefined);
  try {
    return await buildViews(items);
  } finally {
    void removeRefererRule(rule);
  }
}

async function buildViews(items: MediaItem[]): Promise<MediaView[]> {
  const splits = items.filter((i) => i.splitTrack);
  const others = items.filter((i) => !i.splitTrack);

  const views: MediaView[] = await Promise.all(
    others.map(async (it): Promise<MediaView> => {
      if (it.kind === 'hls') return { ...it, ...(await inspectHls(it)) };
      if (it.kind === 'dash') return { ...it, ...(await inspectDash(it)) };
      return { ...it };
    }),
  );
  views.push(...groupSplits(await Promise.all(splits.map(probeSplit))));

  // Playlists de mídia que já são qualidades/áudio de uma mestre não aparecem soltas.
  const inner = new Set<string>();
  for (const v of views) {
    if (v.kind !== 'hls' || !v.variants) continue;
    v.variants.forEach((x) => inner.add(x.value));
    const master = await cached(`hls:${v.url}`, () => loadHlsMaster(v.url)).catch(() => undefined);
    if (master?.kind === 'master') master.audio.forEach((a) => a.url && inner.add(a.url));
  }
  for (const v of views) if (v.kind === 'hls' && inner.has(v.url)) v.hidden = true;
  return views;
}

// ---------- downloads ----------
async function videoFilename(pageUrl: string | undefined, title: string, ext: string) {
  const s = await getSettings();
  return buildPath({ ...s, template: `Videos/${s.template}` }, { site: siteFromUrl(pageUrl), name: title || 'video', ext });
}

function newJob(label: string, filename: string, tabId?: number): JobRecord {
  const job: JobRecord = { id: crypto.randomUUID(), label, phase: 'preparando', done: 0, total: 0, bytes: 0, filename, tabId };
  jobs.set(job.id, job);
  broadcastJobs();
  return job;
}

/** Arquivo comum (MP4/WebM...): o próprio Chrome baixa, sem passar pela memória. */
export async function downloadDirect(url: string, pageUrl: string | undefined, title: string, mime = '', tabId?: number, pathBase?: string) {
  const ext = extFromMime(mime) ?? extFromUrl(url) ?? 'mp4';
  const job = newJob(title || url, pathBase ? await fixedVideoPath(pathBase, ext) : await videoFilename(pageUrl, title, ext), tabId);
  try {
    job.ruleId = await addRefererRule(pageUrl, [url]);
    const dlId = await browser.downloads.download({ url, filename: job.filename, conflictAction: 'uniquify', saveAs: false });
    updateJob({ id: job.id, phase: 'baixando' });
    trackDownload(dlId, job.id);
  } catch (e) {
    updateJob({ id: job.id, phase: 'erro', error: (e as Error).message });
  }
  return job;
}

/**
 * Mesmo arquivo em vários endereços (CDNs alternativas, como no TikTok): tenta um por vez até um
 * terminar. Cada tentativa leva Referer/Origin da página.
 */
export async function downloadWithFallback(urls: string[], pageUrl: string | undefined, label: string, pathBase: string, tabId?: number) {
  if (!urls.length) throw new Error(t('noVideoUrl'));
  const job = newJob(label, await fixedVideoPath(pathBase, 'mp4'), tabId);
  void (async () => {
    let lastErr = '';
    for (const url of urls) {
      const rule = await addRefererRule(pageUrl, [url]).catch(() => undefined);
      try {
        const dlId = await browser.downloads.download({ url, filename: job.filename, conflictAction: 'uniquify', saveAs: false });
        updateJob({ id: job.id, phase: 'baixando' });
        const end = await new Promise<{ ok: boolean; err?: string }>((res) => {
          const l = (d: { id: number; state?: { current?: string }; error?: { current?: string } }) => {
            if (d.id !== dlId) return;
            if (d.state?.current === 'complete') res({ ok: true });
            else if (d.state?.current === 'interrupted') res({ ok: false, err: d.error?.current });
            else return;
            browser.downloads.onChanged.removeListener(l);
          };
          browser.downloads.onChanged.addListener(l);
        });
        if (end.ok) {
          updateJob({ id: job.id, phase: 'concluido' });
          return;
        }
        lastErr = end.err ?? t('interrupted');
        await browser.downloads.erase({ id: dlId }).catch(() => {});
      } catch (e) {
        lastErr = (e as Error).message;
      } finally {
        void removeRefererRule(rule);
      }
    }
    updateJob({ id: job.id, phase: 'erro', error: lastErr || t('allUrlsFailed') });
  })();
  return job;
}

async function fixedVideoPath(pathBase: string, ext: string) {
  const s = await getSettings();
  return [s.baseFolder, ...pathBase.split('/')].filter((x) => x && x !== '.' && x !== '..').map((x) => sanitizeSegment(x)).join('/') + `.${ext}`;
}

/** VSL da VTurb: AIO/VSLs/<site>/<título da página> - vturb-<id do vídeo>.mp4 */
function vslPathBase(mediaUrl: string, pageUrl: string | undefined, title: string): string | undefined {
  if (!isVturbMedia(mediaUrl)) return undefined;
  return `VSLs/${siteFromUrl(pageUrl) || 'site'}/${sanitizeSegment(title || 'VSL', 90)} - vturb-${vturbVideoId(mediaUrl)}`;
}

async function startOffscreenJob(spec: JobSpec, pageUrl: string | undefined, title: string, tabId?: number) {
  const vsl = vslPathBase(spec.mode === 'split' ? spec.videoUrl : spec.url, pageUrl, title);
  const job = newJob(title || t('videoName'), vsl ? await fixedVideoPath(vsl, 'mp4') : await videoFilename(pageUrl, title, 'mp4'), tabId);
  const urls = spec.mode === 'split' ? [spec.videoUrl, spec.audioUrl ?? ''] : [spec.url, 'audioUrl' in spec ? (spec.audioUrl ?? '') : ''];
  job.ruleId = await addRefererRule(pageUrl, urls.filter(Boolean));
  await ensureOffscreen();
  await toOffscreen({ target: 'offscreen', type: 'job', id: job.id, spec, filename: job.filename, lang: getLang() });
  return job;
}

export async function downloadHlsUrl(url: string, pageUrl: string | undefined, title: string, tabId?: number) {
  let audioUrl: string | undefined;
  let videoUrl = url;
  const pl = await cached(`hls:${url}`, () => loadHlsMaster(url)).catch(() => undefined);
  if (pl?.kind === 'master' && pl.variants[0]) {
    videoUrl = pl.variants[0].url;
    audioUrl = hlsAudioFor(pl, videoUrl);
  }
  return startOffscreenJob({ mode: 'hls', url: videoUrl, audioUrl }, pageUrl, title, tabId);
}

export async function downloadMediaItem(tabId: number, key: string, variant?: string) {
  const views = await listVideos(tabId);
  const v = views.find((m) => m.key === key);
  if (!v) throw new Error(t('videoNotFound'));
  if (v.blocked) throw new Error(v.note ?? t('cantDownload'));
  const tab = await browser.tabs.get(tabId).catch(() => undefined);
  const page = tab?.url;
  const title = tab?.title ?? '';

  switch (v.kind) {
    case 'hls': {
      if (!v.variants?.length) return startOffscreenJob({ mode: 'hls', url: v.url }, page, title, tabId);
      const chosen = variant ?? v.variants[0].value;
      const master = await cached(`hls:${v.url}`, () => loadHlsMaster(v.url));
      const audioUrl = master.kind === 'master' ? hlsAudioFor(master, chosen) : undefined;
      return startOffscreenJob({ mode: 'hls', url: chosen, audioUrl }, page, title, tabId);
    }
    case 'dash':
      return startOffscreenJob({ mode: 'dash', url: v.url, videoId: variant ?? v.variants?.find((x) => !x.disabled)?.value }, page, title, tabId);
    case 'split': {
      const items = await getMedia(tabId);
      const infos = await Promise.all(items.filter((i) => i.splitTrack).map(probeSplit));
      const videoUrl = variant ?? v.variants![0].value;
      const asset = infos.find((i) => i.item.url === videoUrl)?.asset;
      const audios = infos.filter((i) => i.kind === 'audio' && (asset ? i.asset === asset : true));
      const audio = audios.sort((a, b) => (b.item.size ?? 0) - (a.item.size ?? 0))[0];
      return startOffscreenJob({ mode: 'split', videoUrl, audioUrl: v.mergesAudio ? audio?.item.url : undefined }, page, title, tabId);
    }
    default:
      return downloadDirect(v.url, page, title, v.mime, tabId);
  }
}

const heightOf = (v: MediaView) => Math.max(0, ...(v.variants ?? []).filter((x) => !x.disabled).map((x) => Number(/(\d{3,4})p/.exec(x.label)?.[1] ?? 0)));

/**
 * Download rápido do vídeo da página na maior qualidade: entre os fluxos detectados na rede,
 * o de maior resolução; sem resolução conhecida, o endereço do próprio player; por fim, o maior arquivo.
 */
export async function downloadBest(tabId: number, src?: string, player?: string) {
  // Player VTurb: o próprio player.js diz qual é o vídeo, mesmo antes do play e com vários players na página.
  if (player) {
    const master = await vturbMaster(player).catch(() => undefined);
    if (master) {
      const tab = await browser.tabs.get(tabId).catch(() => undefined);
      return downloadHlsUrl(master, tab?.url, tab?.title ?? '', tabId);
    }
  }
  const views = (await listVideos(tabId)).filter((v) => !v.hidden && !v.blocked);
  const tall = views.filter((v) => heightOf(v) > 0).sort((a, b) => heightOf(b) - heightOf(a));
  if (tall[0]) return downloadMediaItem(tabId, tall[0].key);
  if (src && /^https?:/.test(src)) {
    const tab = await browser.tabs.get(tabId).catch(() => undefined);
    return /\.m3u8(\?|$)/i.test(src) ? downloadHlsUrl(src, tab?.url, tab?.title ?? '', tabId) : downloadDirect(src, tab?.url, tab?.title ?? '', '', tabId);
  }
  const score = (v: MediaView) => (v.kind === 'hls' || v.kind === 'dash' ? 3 : v.kind === 'split' ? 2 : 1);
  const pick = views.sort((a, b) => score(b) - score(a) || (b.size ?? 0) - (a.size ?? 0))[0];
  if (!pick) throw new Error(t('noneDownloadable'));
  return downloadMediaItem(tabId, pick.key);
}

export function cancelVideoJob(id: string) {
  const j = jobs.get(id);
  if (!j) return;
  if (!FINAL.includes(j.phase)) void toOffscreen({ target: 'offscreen', type: 'cancel', id }).catch(() => {});
  updateJob({ id, phase: 'cancelado' });
}

export function clearFinishedJobs() {
  for (const [id, j] of jobs) if (FINAL.includes(j.phase)) jobs.delete(id);
  broadcastJobs();
}

function trackDownload(dlId: number, jobId: string, onEnd?: () => void) {
  const l = (d: { id: number; state?: { current?: string }; error?: { current?: string } }) => {
    if (d.id !== dlId) return;
    if (d.state?.current === 'complete') updateJob({ id: jobId, phase: 'concluido' });
    else if (d.state?.current === 'interrupted') updateJob({ id: jobId, phase: 'erro', error: d.error?.current ?? t('interrupted') });
    else return;
    browser.downloads.onChanged.removeListener(l);
    onEnd?.();
  };
  browser.downloads.onChanged.addListener(l);
}

/** Mensagens vindas do offscreen. Retorna true se tratou. */
export function handleOffscreenMessage(m: FromOffscreen): boolean {
  if (m?.type === 'video-job-update') {
    if (jobs.get(m.job.id)?.phase !== 'cancelado') updateJob(m.job);
    return true;
  }
  if (m?.type === 'video-ready') {
    updateJob({ id: m.id, phase: 'salvando', bytes: m.bytes });
    browser.downloads
      .download({ url: m.blobUrl, filename: m.filename, conflictAction: 'uniquify', saveAs: false })
      .then((dlId) => trackDownload(dlId, m.id, () => void toOffscreen({ target: 'offscreen', type: 'revoke', blobUrl: m.blobUrl }).catch(() => {})))
      .catch((e) => updateJob({ id: m.id, phase: 'erro', error: (e as Error).message }));
    return true;
  }
  return false;
}

/** Rótulo curto da melhor opção de um item (para o menu dentro da página). */
export function bestLabel(v: MediaView): string {
  const kind = isVturbMedia(v.url) ? 'VSL VTurb' : v.kind === 'hls' ? 'HLS' : v.kind === 'dash' ? 'DASH' : v.kind === 'split' ? t('videoAudio') : (v.mime.split('/')[1] ?? t('videoKind')).toUpperCase();
  const q = v.variants?.find((x) => !x.disabled)?.label;
  const size = v.size && (v.kind === 'file' || v.kind === 'split') ? `${(v.size / 1048576).toFixed(1)} MB` : '';
  return [kind, q, size].filter(Boolean).join(' · ');
}
