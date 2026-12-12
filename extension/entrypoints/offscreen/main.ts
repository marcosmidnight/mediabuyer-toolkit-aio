/** Documento invisível: faz o trabalho pesado de vídeo (baixar trechos, decifrar, juntar). */
import { browser } from 'wxt/browser';
import { setLang } from '@/core/i18n';
import { downloadDash, downloadSplit, loadMpd } from '@/modules/video/dash-download';
import type { Progress } from '@/modules/video/fetch';
import { flattenMp4 } from '@/modules/video/flatten';
import { downloadHls } from '@/modules/video/hls-download';
import { shotFinish, shotStart, shotTile } from '@/modules/shot/stitch';
import type { DashSummary, FromOffscreen, JobSpec, OffscreenMsg } from '@/modules/video/types';

const running = new Map<string, AbortController>();
const post = (m: FromOffscreen) => browser.runtime.sendMessage(m).catch(() => {});

browser.runtime.onMessage.addListener((msg: OffscreenMsg, _s, sendResponse) => {
  if (msg?.target !== 'offscreen') return;
  // Sem chrome.storage aqui: o background manda o idioma junto com os pedidos que geram texto.
  if ('lang' in msg && msg.lang) setLang(msg.lang);
  switch (msg.type) {
    case 'job':
      void runJob(msg.id, msg.spec, msg.filename);
      return;
    case 'inspect-dash':
      inspectDash(msg.url).then(
        (summary) => sendResponse({ ok: true, summary }),
        (e) => sendResponse({ ok: false, error: (e as Error).message }),
      );
      return true;
    case 'cancel':
      running.get(msg.id)?.abort();
      return;
    case 'revoke':
      URL.revokeObjectURL(msg.blobUrl);
      return;
    case 'shot-start':
      shotStart(msg.id, msg.cssW, msg.cssH, msg.outScale, msg.format, msg.quality);
      sendResponse({ ok: true });
      return;
    case 'shot-tile':
      shotTile(msg.id, msg.dataUrl, msg.y, msg.viewW, msg.viewH).then(
        () => sendResponse({ ok: true }),
        (e) => sendResponse({ ok: false, error: (e as Error).message }),
      );
      return true;
    case 'shot-finish':
      shotFinish(msg.id).then(
        (urls) => sendResponse({ ok: true, urls }),
        (e) => sendResponse({ ok: false, error: (e as Error).message }),
      );
      return true;
  }
});

async function inspectDash(url: string): Promise<DashSummary> {
  const m = await loadMpd(url);
  const label = (r: { height?: number; bandwidth: number; lang?: string; mimeType: string }, kind: 'v' | 'a') =>
    [kind === 'v' && r.height ? `${r.height}p` : '', kind === 'a' && r.lang ? r.lang : '', `${Math.round(r.bandwidth / 1000)} kbps`, /webm/.test(r.mimeType) ? 'WebM' : '']
      .filter(Boolean)
      .join(' · ');
  return {
    isLive: m.isLive,
    drm: m.drm,
    duration: m.duration,
    multiPeriod: m.multiPeriod,
    videos: m.videos.map((r) => ({ id: r.id, label: label(r, 'v'), webm: /webm/.test(r.mimeType) })),
    audios: m.audios.map((r) => ({ id: r.id, label: label(r, 'a'), webm: /webm/.test(r.mimeType) })),
  };
}

async function runJob(id: string, spec: JobSpec, filename: string) {
  const ctrl = new AbortController();
  running.set(id, ctrl);
  let lastSent = 0;
  const onProgress = (p: Progress) => {
    const now = Date.now();
    if (now - lastSent < 250 && p.phase === 'baixando' && p.done !== p.total) return; // não inunda o popup
    lastSent = now;
    post({ type: 'video-job-update', job: { id, phase: p.phase, done: p.done, total: p.total, bytes: p.bytes } });
  };
  try {
    const blob =
      spec.mode === 'hls'
        ? await downloadHls(spec.url, spec.audioUrl, onProgress, ctrl.signal)
        : spec.mode === 'dash'
          ? await downloadDash(spec.url, spec.videoId, spec.audioId, onProgress, ctrl.signal)
          : await downloadSplit(spec.videoUrl, spec.audioUrl, onProgress, ctrl.signal);
    // MP4 fragmentado não abre direito no QuickTime/Finder/iPhone: vira MP4 comum.
    let out = blob;
    try {
      out = flattenMp4(new Uint8Array(await blob.arrayBuffer())) ?? blob;
    } catch (e) {
      console.warn('AIO: não consegui converter para MP4 comum', e);
    }
    post({ type: 'video-ready', id, blobUrl: URL.createObjectURL(out), filename, bytes: out.size });
  } catch (e) {
    const cancelled = ctrl.signal.aborted;
    post({ type: 'video-job-update', job: { id, phase: cancelled ? 'cancelado' : 'erro', error: cancelled ? undefined : (e as Error).message } });
  } finally {
    running.delete(id);
  }
}
