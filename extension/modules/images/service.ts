/** Lado do background: baixa, converte e salva imagens. */
import { browser } from 'wxt/browser';
import { blobToDataUrl, dataUrlToBlob, fetchBlob, headBytes } from '@/core/blob';
import type { ImageFormat } from '@/core/messages';
import { baseNameFromUrl, buildPath, extFromMime, extFromUrl, sanitizeSegment, siteFromUrl, sniffExt } from '@/core/naming';
import { getSettings, type Settings } from '@/core/settings';
import { t } from './i18n';
import { upgradeImageUrl } from './upgrade-url';

export interface ImageRequest {
  url: string;
  /** Já com os bytes (usado para blob: da página, que o background não alcança). */
  dataUrl?: string;
  format: ImageFormat;
  pageUrl?: string;
  /** Caminho fixo (relativo à pasta base, sem extensão). Ex.: anúncios -> Anuncios/<Anunciante>/<início>_<ID>. */
  pathBase?: string;
}

interface Loaded {
  blob: Blob;
  srcUrl: string;
}

/** Tenta a versão em alta resolução e depois a URL original. */
async function loadImage(req: ImageRequest): Promise<Loaded | undefined> {
  if (req.dataUrl) return { blob: await dataUrlToBlob(req.dataUrl), srcUrl: req.url };
  if (req.url.startsWith('data:')) return { blob: await dataUrlToBlob(req.url), srcUrl: req.url };
  const up = upgradeImageUrl(req.url);
  for (const u of up !== req.url ? [up, req.url] : [req.url]) {
    try {
      const blob = await fetchBlob(u);
      if (/^text\/html/i.test(blob.type)) continue; // página de erro, não imagem
      return { blob, srcUrl: u };
    } catch {
      /* tenta a próxima */
    }
  }
  return undefined;
}

function fixedPath(baseFolder: string, pathBase: string, ext: string): string {
  const segs = [baseFolder, ...pathBase.split('/')].map((x) => x.trim()).filter((x) => x && x !== '.' && x !== '..').map((x) => sanitizeSegment(x));
  return `${segs.join('/')}.${ext}`;
}

export async function convertBlob(blob: Blob, fmt: Exclude<ImageFormat, 'original'>, quality: number): Promise<Blob> {
  let bmp: ImageBitmap;
  try {
    bmp = await createImageBitmap(blob);
  } catch {
    throw new Error(
      blob.type.includes('svg') ? t('svgNoConvert') : t('formatNoConvert'),
    );
  }
  const canvas = new OffscreenCanvas(bmp.width, bmp.height);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error(t('noCanvas'));
  if (fmt === 'jpg') {
    ctx.fillStyle = '#ffffff'; // JPG não tem transparência
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  ctx.drawImage(bmp, 0, 0);
  bmp.close();
  return canvas.convertToBlob({ type: fmt === 'jpg' ? 'image/jpeg' : `image/${fmt}`, quality });
}

async function pickExt(blob: Blob, srcUrl: string): Promise<string> {
  return sniffExt(await headBytes(blob)) ?? extFromMime(blob.type) ?? extFromUrl(srcUrl) ?? 'jpg';
}

export async function downloadImage(req: ImageRequest, opts: { saveAs?: boolean; settings?: Settings } = {}) {
  const s = opts.settings ?? (await getSettings());
  const site = siteFromUrl(req.pageUrl ?? req.url);
  const loaded = await loadImage(req);

  // Não deu para ler os bytes (ex.: CDN que exige Referer). Deixa o Chrome baixar direto.
  if (!loaded) {
    if (req.format !== 'original') throw new Error(t('cantReadToConvert'));
    if (req.url.startsWith('blob:')) throw new Error(t('blobUnavailable'));
    const ext0 = extFromUrl(req.url) ?? 'jpg';
    const filename = req.pathBase ? fixedPath(s.baseFolder, req.pathBase, ext0) : buildPath(s, { site, name: baseNameFromUrl(req.url) || t('imageFile'), ext: ext0 });
    const id = await browser.downloads.download({ url: req.url, filename, saveAs: opts.saveAs ?? s.saveAs, conflictAction: 'uniquify' });
    return { id, filename };
  }

  let { blob } = loaded;
  let ext: string;
  if (req.format === 'original') {
    ext = await pickExt(blob, loaded.srcUrl);
  } else {
    blob = await convertBlob(blob, req.format, s.jpgQuality);
    ext = req.format;
  }
  const name = baseNameFromUrl(loaded.srcUrl) || baseNameFromUrl(req.url) || t('imageFile');
  const filename = req.pathBase ? fixedPath(s.baseFolder, req.pathBase, ext) : buildPath(s, { site, name, ext });
  const url = await blobToDataUrl(blob);
  const id = await browser.downloads.download({ url, filename, saveAs: opts.saveAs ?? s.saveAs, conflictAction: 'uniquify' });
  return { id, filename };
}

/** Converte qualquer imagem em PNG (para copiar para a área de transferência). */
export async function imageAsPng(req: { url: string; dataUrl?: string }): Promise<string> {
  const loaded = await loadImage({ ...req, format: 'png' });
  if (!loaded) throw new Error(t('cantReadImage'));
  const png = loaded.blob.type === 'image/png' ? loaded.blob : await convertBlob(loaded.blob, 'png', 1);
  return blobToDataUrl(png, 'image/png');
}

/** Baixa várias imagens com no máximo `concurrency` ao mesmo tempo. */
export async function downloadMany(
  items: { url: string }[],
  format: ImageFormat,
  pageUrl: string | undefined,
  onProgress: (done: number, failed: number, total: number) => void,
  concurrency = 4,
) {
  const settings = await getSettings();
  const total = items.length;
  let next = 0;
  let done = 0;
  let failed = 0;
  const errors: string[] = [];
  async function worker() {
    while (next < total) {
      const item = items[next++];
      try {
        await downloadImage({ url: item.url, format, pageUrl }, { saveAs: false, settings });
      } catch (e) {
        failed++;
        errors.push(`${item.url}: ${(e as Error).message}`);
      }
      done++;
      onProgress(done, failed, total);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, total) }, worker));
  return { done, failed, total, errors: errors.slice(0, 20) };
}
