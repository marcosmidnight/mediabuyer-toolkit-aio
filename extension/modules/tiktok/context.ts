/** Ponte síncrona entre o botão flutuante / barra e o script do TikTok (mesmo mundo isolado). */
import type { TtItem } from './parse';

export interface TtContextRequest {
  el: Element | null;
  reply(item: TtItem | undefined): void;
}

export const isTikTok = () => /(^|\.)tiktok\.com$/.test(location.hostname);

/** Item do vídeo sob este elemento; sem elemento, o vídeo que está tocando na tela. */
export function ttContext(el: Element | null): TtItem | undefined {
  if (!isTikTok()) return undefined;
  let item: TtItem | undefined;
  document.dispatchEvent(new CustomEvent('aio-tt-context', { detail: { el, reply: (i: TtItem | undefined) => (item = i) } satisfies TtContextRequest }));
  return item;
}
