export interface CollectedImage {
  url: string;
  w: number;
  h: number;
  alt: string;
  kind: 'img' | 'bg' | 'meta';
}

/**
 * Roda DENTRO da página via chrome.scripting.executeScript.
 * Precisa ser autocontida: nada de imports nem variáveis de fora da função.
 */
export function collectImagesInPage(): CollectedImage[] {
  const out = new Map<string, CollectedImage>();
  const abs = (u: string) => {
    try {
      return new URL(u, document.baseURI).href;
    } catch {
      return '';
    }
  };
  const placeholder = (u: string) => !u || (u.startsWith('data:') && u.length < 300) || u.startsWith('blob:');
  const add = (u: string, w: number, h: number, alt: string, kind: CollectedImage['kind']) => {
    const url = abs(u);
    if (placeholder(url)) return;
    const prev = out.get(url);
    if (!prev || w * h > prev.w * prev.h) out.set(url, { url, w, h, alt, kind });
  };
  const largestFromSrcset = (s: string | null): string | null => {
    if (!s) return null;
    let best: string | null = null;
    let bestW = -1;
    for (const part of s.split(/,\s+(?=\S)/)) {
      const [u, d = ''] = part.trim().split(/\s+/);
      const w = d.endsWith('w') ? parseFloat(d) : d.endsWith('x') ? parseFloat(d) * 1000 : 0;
      if (u && w > bestW) {
        best = u.replace(/,$/, '');
        bestW = w;
      }
    }
    return best;
  };

  document.querySelectorAll('img').forEach((img) => {
    let u = img.currentSrc || img.src;
    if (placeholder(u)) u = img.getAttribute('data-src') || img.getAttribute('data-original') || img.getAttribute('data-lazy-src') || u;
    const big =
      largestFromSrcset(img.getAttribute('srcset')) ??
      (img.parentElement?.tagName === 'PICTURE' ? largestFromSrcset(img.parentElement.querySelector('source')?.getAttribute('srcset') ?? null) : null);
    // Com srcset, naturalWidth reflete a versão exibida, não a maior: deixa o popup medir (0 = desconhecido).
    if (big) add(big, 0, 0, img.alt || '', 'img');
    else add(u, img.naturalWidth, img.naturalHeight, img.alt || '', 'img');
  });

  const all = document.querySelectorAll('body *');
  const limit = Math.min(all.length, 8000);
  for (let i = 0; i < limit; i++) {
    const bi = getComputedStyle(all[i]).backgroundImage;
    if (!bi || bi === 'none' || !bi.includes('url(')) continue;
    for (const m of bi.matchAll(/url\(\s*(['"]?)(.*?)\1\s*\)/g)) add(m[2], 0, 0, '', 'bg');
  }

  document.querySelectorAll('meta[property="og:image"], meta[name="twitter:image"]').forEach((m) => {
    const c = m.getAttribute('content');
    if (c) add(c, 0, 0, 'og:image', 'meta');
  });

  return [...out.values()];
}
