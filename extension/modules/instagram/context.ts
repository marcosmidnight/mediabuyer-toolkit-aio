/** Ponte entre o botão flutuante (hover) e o script do Instagram, mais nomes e dados de anúncio. */
import { sanitizeSegment } from '@/core/naming';
import type { IgPost } from './parse';

export interface IgContext {
  post: IgPost;
  index: number;
}

export interface IgContextRequest {
  el: Element;
  reply(ctx: IgContext | undefined): void;
}

/** Pergunta (de forma síncrona) ao instagram.content qual post/slide é este elemento. */
export function igContext(el: Element): IgContext | undefined {
  if (location.hostname !== 'www.instagram.com') return undefined;
  let ctx: IgContext | undefined;
  document.dispatchEvent(new CustomEvent('aio-ig-context', { detail: { el, reply: (c: IgContext | undefined) => (ctx = c) } satisfies IgContextRequest }));
  return ctx;
}

export const postUrl = (p: IgPost) => `https://www.instagram.com/p/${p.code}/`;

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/**
 * Caminho (sem extensão, relativo à pasta base):
 * Instagram/<usuário>/<data do post>_<n> - instagram.com-p-<código> - @<usuário>
 * O link e o @ ficam no fim do nome, como pedido.
 */
export function igPathBase(p: IgPost, index: number): string {
  const date = p.takenAt ? ymd(new Date(p.takenAt * 1000)) : ymd(new Date());
  const n = p.items.length > 1 ? `_${String(index + 1).padStart(2, '0')}` : '';
  return `Instagram/${sanitizeSegment(p.username, 60)}/${date}${n} - instagram.com-p-${p.code} - @${p.username}`;
}

/** Linha para colar na planilha (separada por tab): data, biblioteca, página, vazio, post, landing. */
export function adDataLine(p: IgPost, d: { library: string; landing: string }): string {
  const page = p.username ? `https://www.instagram.com/${p.username}/` : 'X';
  return [ymd(new Date()), d.library || 'X', page, '', postUrl(p), d.landing || 'X'].join('\t');
}
