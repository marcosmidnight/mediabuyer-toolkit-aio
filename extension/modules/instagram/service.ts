/** Background: downloads do Instagram e dados de anúncio (Biblioteca + landing page). */
import { browser } from 'wxt/browser';
import { extFromUrl, sanitizeSegment } from '@/core/naming';
import { getSettings } from '@/core/settings';
import { asMobile } from '@/core/mobile-ua';

/** Baixa arquivos com caminho fixo (relativo à pasta base, sem extensão). */
export async function downloadFiles(files: { url: string; pathBase: string; ext?: string }[]) {
  const s = await getSettings();
  const out: string[] = [];
  for (const f of files) {
    const segs = [s.baseFolder, ...f.pathBase.split('/')].filter((x) => x && x !== '.' && x !== '..').map((x) => sanitizeSegment(x, 180));
    const filename = `${segs.join('/')}.${f.ext ?? extFromUrl(f.url) ?? 'jpg'}`;
    await browser.downloads.download({ url: f.url, filename, conflictAction: 'uniquify', saveAs: false });
    out.push(filename);
  }
  return { files: out };
}

async function fetchWithTimeout(url: string, ms: number, init: RequestInit = {}) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    return await fetch(url, { ...init, signal: ctl.signal });
  } finally {
    clearTimeout(t);
  }
}

/**
 * Link da Biblioteca no mesmo formato que o "Sobre este anúncio" abre.
 * A Biblioteca aceita o ID do anúncio do Instagram; o HTML dela traz o page_id do anunciante.
 */
async function libraryLink(adId: string): Promise<{ url: string; pageId?: string }> {
  let pageId: string | undefined;
  try {
    const html = await (await fetchWithTimeout(`https://www.facebook.com/ads/library/?id=${adId}`, 15000, { credentials: 'include' })).text();
    const counts = new Map<string, number>();
    for (const m of html.matchAll(/"page_id":"(\d+)"/g)) counts.set(m[1], (counts.get(m[1]) ?? 0) + 1);
    pageId = [...counts].sort((a, b) => b[1] - a[1])[0]?.[0];
  } catch {
    /* sem page_id: link mais simples */
  }
  const q = new URLSearchParams({ active_status: 'active', ad_type: 'all', country: 'BR', id: adId, is_targeted_country: 'false', media_type: 'all', search_type: 'page', show_details: 'true' });
  let url = `https://www.facebook.com/ads/library/?${q}&sort_data[mode]=total_impressions&sort_data[direction]=desc`;
  if (pageId) url += `&view_all_page_id=${pageId}`;
  return { url, pageId };
}

const META_HOST = /(^|\.)(facebook|instagram|fb)\.com$/;
/** Hospedeiros de arquivo estático que aparecem no HTML e não são destino de ninguém. */
const STATIC_HOST = /fbcdn|akamai|gstatic|googleapis|(^|\.)google\.com$/;

/**
 * Segue o redirecionamento do Facebook até a página de destino real (com UTMs e fbclid).
 *
 * Três saídas, porque o l.php nem sempre redireciona: hoje ele costuma devolver a tela
 * de aviso de link externo, e aí o `u` da URL vem cifrado ("AUB6fYg2…"), não é mais o
 * destino codificado como era antes. Nesse caso o destino está no HTML da própria tela.
 */
async function landing(adLink: string, mobile = false): Promise<string> {
  const go = () => fetchWithTimeout(adLink, 20000, { credentials: 'include', redirect: 'follow' });
  try {
    const res = await (mobile ? asMobile(go, 'https://www.facebook.com/') : go());
    const final = new URL(res.url);
    if (!META_HOST.test(final.hostname)) {
      res.body?.cancel().catch(() => {});
      return final.href;
    }

    const u = final.searchParams.get('u');
    if (u) {
      try {
        const dest = new URL(decodeURIComponent(u));
        if (!META_HOST.test(dest.hostname)) {
          res.body?.cancel().catch(() => {});
          return dest.href;
        }
      } catch {
        /* cifrado: não é URL, segue para o HTML */
      }
    }

    const html = await res.text().catch(() => '');
    for (const m of html.matchAll(/href="(https?:\/\/[^"]+)"/g)) {
      try {
        const dest = new URL(m[1].replace(/&amp;/g, '&'));
        if (!META_HOST.test(dest.hostname) && !STATIC_HOST.test(dest.hostname)) return dest.href;
      } catch {
        /* não era link */
      }
    }
    return '';
  } catch {
    return '';
  }
}

export async function igAdData(adId: string | undefined, adLink: string | undefined, mobile = false) {
  const [lib, land] = await Promise.all([adId ? libraryLink(adId) : Promise.resolve({ url: '', pageId: undefined }), adLink ? landing(adLink, mobile) : Promise.resolve('')]);
  return { library: lib.url, pageId: lib.pageId ?? '', landing: land };
}
