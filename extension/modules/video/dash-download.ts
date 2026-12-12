/** Baixa DASH e faixas separadas (Facebook/Instagram). Roda no offscreen. */
import { parseMpd, type DashManifest, type DashRep } from './dash';
import { Counter, downloadParts, fetchBytes, fetchText, fetchWhole, type Progress } from './fetch';
import { concatBytes, mergeFragmented } from './mp4';
import { t } from './i18n';

export async function loadMpd(url: string, signal?: AbortSignal): Promise<DashManifest> {
  const { text, url: finalUrl } = await fetchText(url, signal);
  return parseMpd(text, finalUrl);
}

async function downloadRep(rep: DashRep, counter: Counter, signal?: AbortSignal): Promise<Uint8Array> {
  if (/webm/i.test(rep.mimeType)) throw new Error(t('dashWebm'));
  const parts = await downloadParts(rep.segments, counter, signal);
  const init = rep.init ? await fetchBytes(rep.init.url, rep.init.range, signal) : undefined;
  return concatBytes(init ? [init, ...parts] : parts);
}

export async function downloadDash(
  url: string,
  videoId: string | undefined,
  audioId: string | undefined,
  onProgress: (p: Progress) => void,
  signal?: AbortSignal,
): Promise<Blob> {
  const counter = new Counter(onProgress);
  counter.phase('preparando');
  const m = await loadMpd(url, signal);
  if (m.isLive) throw new Error(t('liveStream'));
  if (m.drm) throw new Error(t('drmBlocked'));
  const video = m.videos.find((r) => r.id === videoId) ?? m.videos[0];
  const audio = audioId === 'none' ? undefined : (m.audios.find((r) => r.id === audioId) ?? m.audios[0]);
  if (!video && !audio) throw new Error(t('noTracks'));
  counter.total = (video?.segments.length ?? 0) + (audio?.segments.length ?? 0);
  const v = video ? await downloadRep(video, counter, signal) : undefined;
  const a = audio ? await downloadRep(audio, counter, signal) : undefined;
  counter.phase('juntando');
  if (v && a) return mergeFragmented(v, a);
  return new Blob([(v ?? a)!] as BlobPart[], { type: v ? 'video/mp4' : 'audio/mp4' });
}

/** Facebook/Instagram: baixa o arquivo de vídeo e o de áudio inteiros e junta. */
export async function downloadSplit(videoUrl: string, audioUrl: string | undefined, onProgress: (p: Progress) => void, signal?: AbortSignal): Promise<Blob> {
  const counter = new Counter(onProgress);
  counter.phase('preparando');
  const [v, a] = await Promise.all([fetchWhole(videoUrl, counter, signal), audioUrl ? fetchWhole(audioUrl, counter, signal) : undefined]);
  counter.phase('juntando');
  return a ? mergeFragmented(v, a) : new Blob([v] as BlobPart[], { type: 'video/mp4' });
}
