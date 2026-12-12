/** Background: downloads do Instagram e dados de anúncio (Biblioteca + landing page). */
import { browser } from 'wxt/browser';
import { extFromUrl, sanitizeSegment } from '@/core/naming';
import { getSettings } from '@/core/settings';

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

/** Segue o ig_redirect do Facebook até a página de destino real (com UTMs e fbclid). */
async function landing(adLink: string): Promise<string> {
  try {
    const res = await fetchWithTimeout(adLink, 20000, { credentials: 'include', redirect: 'follow' });
    res.body?.cancel().catch(() => {});
    let final = new URL(res.url);
    // Página intermediária l.facebook.com/l.php?u=<destino>
    if (/^l\.(facebook|instagram)\.com$/.test(final.hostname) && final.searchParams.get('u')) final = new URL(final.searchParams.get('u')!);
    if (/(^|\.)facebook\.com$|(^|\.)instagram\.com$/.test(final.hostname)) return '';
    return final.href;
  } catch {
    return '';
  }
}

export async function igAdData(adId: string | undefined, adLink: string | undefined) {
  const [lib, land] = await Promise.all([adId ? libraryLink(adId) : Promise.resolve({ url: '', pageId: undefined }), adLink ? landing(adLink) : Promise.resolve('')]);
  return { library: lib.url, pageId: lib.pageId ?? '', landing: land };
}
