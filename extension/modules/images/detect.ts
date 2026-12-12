/** Detecção de imagens na página (roda no content script). */

export interface ImageHit {
  el: Element;
  url: string;
  kind: 'img' | 'bg' | 'video';
  naturalWidth?: number;
  naturalHeight?: number;
}

const LAZY_ATTRS = ['data-src', 'data-original', 'data-lazy-src', 'data-url', 'data-hi-res-src', 'data-full', 'data-zoom-image'];

export function absUrl(u: string): string {
  try {
    return new URL(u, document.baseURI).href;
  } catch {
    return u;
  }
}

/** Parser de srcset que aguenta vírgulas dentro da URL (ex.: Cloudinary "w_100,h_100"). */
export function parseSrcset(s: string): { url: string; desc: string }[] {
  const out: { url: string; desc: string }[] = [];
  let i = 0;
  while (i < s.length) {
    while (i < s.length && /[\s,]/.test(s[i])) i++;
    let start = i;
    while (i < s.length && !/\s/.test(s[i])) i++;
    let url = s.slice(start, i);
    let desc = '';
    if (url.endsWith(',')) {
      url = url.replace(/,+$/, '');
    } else {
      while (i < s.length && /\s/.test(s[i])) i++;
      start = i;
      while (i < s.length && s[i] !== ',') i++;
      desc = s.slice(start, i).trim();
      i++;
    }
    if (url) out.push({ url, desc });
  }
  return out;
}

function isPlaceholder(u: string): boolean {
  return !u || (u.startsWith('data:') && u.length < 300) || /\/(blank|spacer|pixel|transparent)\.(gif|png)/i.test(u);
}

/** Escolhe a maior versão disponível de um <img> (srcset, <picture>, lazy-load). */
export function bestImgUrl(img: HTMLImageElement): string {
  const cands: { url: string; w: number }[] = [];
  const add = (srcset: string | null) => {
    if (!srcset) return;
    for (const { url, desc } of parseSrcset(srcset)) {
      let w = 0;
      if (desc.endsWith('w')) w = parseFloat(desc);
      else if (desc.endsWith('x')) w = parseFloat(desc) * 1000;
      cands.push({ url: absUrl(url), w: Number.isFinite(w) ? w : 0 });
    }
  };
  add(img.getAttribute('srcset'));
  add(img.getAttribute('data-srcset'));
  if (img.parentElement?.tagName === 'PICTURE') {
    img.parentElement.querySelectorAll('source').forEach((s) => add(s.getAttribute('srcset') ?? s.getAttribute('data-srcset')));
  }

  let best = img.currentSrc || img.src;
  if (isPlaceholder(best)) {
    for (const a of LAZY_ATTRS) {
      const v = img.getAttribute(a);
      if (v && !isPlaceholder(v)) {
        best = absUrl(v);
        break;
      }
    }
  }
  const top = cands.filter((c) => !isPlaceholder(c.url)).sort((a, b) => b.w - a.w)[0];
  if (top && top.w > 0) best = top.url;
  return best;
}

export function bgImageUrl(el: Element): string | null {
  const bi = getComputedStyle(el).backgroundImage;
  if (!bi || bi === 'none') return null;
  const m = /url\(\s*(['"]?)(.*?)\1\s*\)/.exec(bi); // primeira camada = a de cima
  return m && m[2] && !isPlaceholder(m[2]) ? absUrl(m[2]) : null;
}

function bigEnough(el: Element, min: number): boolean {
  const r = el.getBoundingClientRect();
  return r.width >= min && r.height >= min;
}

/**
 * Recebe a pilha de elementos sob o mouse (document.elementsFromPoint) e devolve a imagem.
 * Usar a pilha inteira (e não só o alvo do evento) faz funcionar em sites que cobrem a foto
 * com uma camada transparente, como o Instagram.
 */
/** Players de vídeo cujo <video> não aparece no documento (Shadow DOM fechado: VTurb e outros). */
const VIDEO_HOSTS = 'vturb-smartplayer, [data-aio-video]';

export function findImageAt(stack: Element[], minSize: number): ImageHit | null {
  const player = stack[0]?.closest(VIDEO_HOSTS);
  if (player && bigEnough(player, Math.max(minSize, 120))) return { el: player, url: '', kind: 'video' };
  for (const el of stack.slice(0, 15)) {
    const tag = el.tagName;
    if (tag === 'HTML' || tag === 'BODY') break;
    if (tag === 'VIDEO') {
      const v = el as HTMLVideoElement;
      if (bigEnough(v, Math.max(minSize, 120))) {
        return { el, url: v.currentSrc || v.src || '', kind: 'video', naturalWidth: v.videoWidth, naturalHeight: v.videoHeight };
      }
      continue;
    }
    if (tag === 'IMG') {
      const img = el as HTMLImageElement;
      const url = bestImgUrl(img);
      if (url && !isPlaceholder(url) && bigEnough(img, minSize)) {
        return { el, url, kind: 'img', naturalWidth: img.naturalWidth, naturalHeight: img.naturalHeight };
      }
      continue;
    }
    const bg = bgImageUrl(el);
    if (bg && bigEnough(el, minSize)) return { el, url: bg, kind: 'bg' };
  }
  return null;
}
