/** Lado da página: acha o player.js de um player VTurb (que diz qual é o vídeo). */
const HOSTS = 'vturb-smartplayer, [id^="vid_"], [id^="vid-"]';

export function vturbPlayer(el?: Element | null): string | undefined {
  const host = el ? el.closest(HOSTS) : document.querySelector('vturb-smartplayer') ?? [...document.querySelectorAll(HOSTS)].find((h) => /^vid[-_][a-f0-9]{16,}$/i.test(h.id));
  const id = /^vid[-_]([a-f0-9]{16,})$/i.exec(host?.id ?? '')?.[1];
  if (!id) return undefined;
  const want = (u: string) => u.startsWith('https://scripts.converteai.net/') && u.includes(`/players/${id}/`) && /\.js(\?|$)/.test(u);
  return [...document.scripts].map((s) => s.src).find(want) ?? performance.getEntriesByType('resource').map((e) => e.name).find(want);
}
