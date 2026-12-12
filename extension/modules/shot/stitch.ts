/**
 * Offscreen: monta o print da página inteira a partir das capturas de tela (uma por rolagem).
 * Páginas muito longas viram várias partes: um canvas tem limite de altura (~16 mil px seguros).
 */
import { t } from './i18n';

const PART_MAX_PX = 16000;

interface Job {
  cssW: number;
  cssH: number;
  outScale: number;
  format: 'png' | 'jpg';
  quality: number;
  partCss: number; // altura de cada parte, em px da página
  parts: (OffscreenCanvas | null)[];
  urls: string[];
}
const jobs = new Map<string, Job>();

export function shotStart(id: string, cssW: number, cssH: number, outScale: number, format: 'png' | 'jpg', quality: number) {
  const partCss = Math.floor(PART_MAX_PX / outScale);
  jobs.set(id, { cssW, cssH, outScale, format, quality, partCss, parts: Array(Math.ceil(cssH / partCss)).fill(null), urls: [] });
}

function part(j: Job, i: number): OffscreenCanvas {
  let c = j.parts[i];
  if (!c) {
    const h = Math.min(j.partCss, j.cssH - i * j.partCss);
    c = new OffscreenCanvas(Math.round(j.cssW * j.outScale), Math.round(h * j.outScale));
    const g = c.getContext('2d')!;
    g.fillStyle = '#fff';
    g.fillRect(0, 0, c.width, c.height);
    j.parts[i] = c;
  }
  return c;
}

async function finalize(j: Job, i: number) {
  const c = j.parts[i];
  if (!c) return;
  const blob = await c.convertToBlob(j.format === 'jpg' ? { type: 'image/jpeg', quality: j.quality } : { type: 'image/png' });
  j.urls[i] = URL.createObjectURL(blob);
  j.parts[i] = null; // libera a memória do canvas
  c.width = c.height = 0;
}

export async function shotTile(id: string, dataUrl: string, y: number, viewW: number, viewH: number) {
  const j = jobs.get(id);
  if (!j) throw new Error(t('notStarted'));
  const bmp = await createImageBitmap(await (await fetch(dataUrl)).blob());
  const s = bmp.width / viewW; // pixels da captura por px da página (zoom e tela retina)
  const bottom = Math.min(y + viewH, j.cssH);
  for (let i = Math.floor(y / j.partCss); i < j.parts.length && i * j.partCss < bottom; i++) {
    if (j.urls[i]) continue;
    const top = i * j.partCss;
    const g = part(j, i).getContext('2d')!;
    g.imageSmoothingQuality = 'high';
    // Corta a barra de rolagem (largura da captura > largura útil da página).
    g.drawImage(bmp, 0, 0, j.cssW * s, (bottom - y) * s, 0, (y - top) * j.outScale, j.cssW * j.outScale, (bottom - y) * j.outScale);
  }
  bmp.close();
  // Partes que já ficaram para trás podem ser fechadas.
  for (let i = 0; i < j.parts.length; i++) if (!j.urls[i] && (i + 1) * j.partCss <= y) await finalize(j, i);
}

export async function shotFinish(id: string): Promise<string[]> {
  const j = jobs.get(id);
  if (!j) throw new Error(t('notStarted'));
  for (let i = 0; i < j.parts.length; i++) if (!j.urls[i]) await finalize(j, i);
  jobs.delete(id);
  return j.urls.filter(Boolean);
}
