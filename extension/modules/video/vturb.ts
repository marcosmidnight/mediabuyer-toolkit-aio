/**
 * VTurb (ConverteAI): o player de VSL mais comum no Brasil.
 * O vídeo fica dentro de um Shadow DOM fechado e toca via HLS (blob:), mas o player.js de cada
 * player traz o endereço exato da playlist mestre: cdn.converteai.net/<conta>/<vídeo>/main.m3u8.
 */
const MEDIA = /^https?:\/\/cdn\.converteai\.net\/([\w-]+)\/([a-f0-9]{16,})\//i;
const PLAYER = /^https:\/\/scripts\.converteai\.net\/([\w-]+)\/players\/([a-f0-9]{16,})\//i;

export const isVturbMedia = (url: string) => MEDIA.test(url);
export const vturbVideoId = (url: string) => MEDIA.exec(url)?.[2];

/** Playlist mestre do vídeo de um player (a partir do endereço do player.js). */
export async function vturbMaster(playerScript: string): Promise<string | undefined> {
  const p = PLAYER.exec(playerScript);
  if (!p) return undefined;
  const r = await fetch(playerScript, { credentials: 'omit' });
  if (!r.ok) return undefined;
  const js = await r.text();
  const direct = /https:\/\/cdn\.converteai\.net\/[\w-]+\/[a-f0-9]{16,}\/main\.m3u8/i.exec(js)?.[0];
  if (direct) return direct;
  const id = /\bid\s*:\s*["']([a-f0-9]{16,})["']/i.exec(js)?.[1];
  return id ? `https://cdn.converteai.net/${p[1]}/${id}/main.m3u8` : undefined;
}
