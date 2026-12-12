/** Lado do background: baixa as mídias dos anúncios em pastas e gera o CSV. */
import { browser } from 'wxt/browser';
import { blobToDataUrl } from '@/core/blob';
import { extFromUrl, nowTime, sanitizeSegment, today } from '@/core/naming';
import { getSettings } from '@/core/settings';
import { buildCsv, type CsvRow } from './csv';
import { t as tr } from './i18n';
import type { AdlibContext, AdlibDownloadOptions, AdRecord } from './types';

export interface AdlibJob {
  running: boolean;
  done: number;
  failed: number;
  total: number;
  folder: string;
  errors: string[];
}

let job: AdlibJob = { running: false, done: 0, failed: 0, total: 0, folder: '', errors: [] };
let cancelled = false;
/** Aba que pediu o download em lote (recebe o progresso na própria página). */
let jobTab: number | undefined;

export function cancelJob() {
  cancelled = true;
}

function broadcast() {
  if (jobTab != null) browser.tabs.sendMessage(jobTab, { type: 'adlib-progress', job }, { frameId: 0 }).catch(() => {});
}

/** Espera o Chrome terminar (ou falhar) um download. */
function waitDownload(id: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const listener = (d: { id: number; state?: { current?: string }; error?: { current?: string } }) => {
      if (d.id !== id) return;
      if (d.state?.current === 'complete') {
        browser.downloads.onChanged.removeListener(listener);
        resolve();
      } else if (d.state?.current === 'interrupted') {
        browser.downloads.onChanged.removeListener(listener);
        reject(new Error(d.error?.current ?? tr('interrupted')));
      }
    };
    browser.downloads.onChanged.addListener(listener);
    // Pode ter terminado antes do listener existir.
    browser.downloads.search({ id }).then(([item]) => {
      if (item?.state === 'complete') listener({ id, state: { current: 'complete' } });
      else if (item?.state === 'interrupted') listener({ id, state: { current: 'interrupted' }, error: { current: item.error } });
    });
  });
}

/** A mesma mídia vem com parâmetros de URL diferentes: compara pelo caminho do arquivo. */
function mediaKey(url: string): string {
  try {
    return new URL(url).pathname;
  } catch {
    return url;
  }
}

interface FileTask {
  url: string;
  path: string; // relativo à pasta da coleta
}

export function planFiles(ad: AdRecord, opts: Pick<AdlibDownloadOptions, 'videos' | 'images' | 'covers'>): FileTask[] {
  const dir = sanitizeSegment(ad.pageName, 60);
  const base = `${ad.startDate || tr('noDate')}_${ad.id}`;
  const vids = ad.media.filter((m) => m.kind === 'video');
  const imgs = ad.media.filter((m) => m.kind === 'image');
  const tasks: FileTask[] = [];
  const n = (list: unknown[], i: number) => (list.length > 1 ? `_${i + 1}` : '');
  vids.forEach((m, i) => {
    if (opts.videos) tasks.push({ url: m.url, path: `${dir}/${base}${n(vids, i)}.mp4` });
    if (opts.covers && m.previewUrl) tasks.push({ url: m.previewUrl, path: `${dir}/${base}${n(vids, i)}${tr('coverSuffix')}.${extFromUrl(m.previewUrl) ?? 'jpg'}` });
  });
  if (opts.images) imgs.forEach((m, i) => tasks.push({ url: m.url, path: `${dir}/${base}${n(imgs, i)}.${extFromUrl(m.url) ?? 'jpg'}` }));
  return tasks;
}

export async function downloadAds(ads: AdRecord[], ctx: AdlibContext, opts: AdlibDownloadOptions, tabId?: number) {
  if (job.running) throw new Error(tr('jobRunning'));
  jobTab = tabId;
  const s = await getSettings();
  const folderName = sanitizeSegment(`${ctx.label} ${today()} ${nowTime().slice(0, 4)}`, 90);
  const root = [s.baseFolder, tr('folder'), folderName].filter(Boolean).map((x) => sanitizeSegment(x)).join('/');

  const rows: CsvRow[] = ads.map((ad) => ({ ad, files: [] }));
  // Variações do mesmo anúncio costumam repetir a mesma mídia: baixa uma vez só
  // e aponta todas as linhas do CSV para o mesmo arquivo.
  const byMedia = new Map<string, { url: string; path: string; rows: CsvRow[] }>();
  for (const row of rows) {
    for (const t of planFiles(row.ad, opts)) {
      const k = mediaKey(t.url);
      const hit = byMedia.get(k);
      if (hit) hit.rows.push(row);
      else byMedia.set(k, { url: t.url, path: t.path, rows: [row] });
    }
  }
  const tasks = [...byMedia.values()];

  cancelled = false;
  job = { running: true, done: 0, failed: 0, total: tasks.length, folder: root, errors: [] };
  broadcast();

  let next = 0;
  async function worker() {
    while (next < tasks.length && !cancelled) {
      const t = tasks[next++];
      try {
        const id = await browser.downloads.download({ url: t.url, filename: `${root}/${t.path}`, conflictAction: 'uniquify', saveAs: false });
        await waitDownload(id);
        for (const r of t.rows) r.files.push(t.path);
      } catch (e) {
        job.failed++;
        if (job.errors.length < 30) job.errors.push(`${t.path}: ${(e as Error).message}`);
      }
      job.done++;
      broadcast();
    }
  }
  try {
    await Promise.all(Array.from({ length: Math.min(3, tasks.length) }, worker));
    if (opts.csv) {
      const csv = buildCsv(rows, ctx, opts.csvSeparator);
      const url = await blobToDataUrl(new Blob([csv], { type: 'text/csv' }), 'text/csv;charset=utf-8');
      await browser.downloads.download({ url, filename: `${root}/${tr('csvFile')}`, conflictAction: 'uniquify', saveAs: false });
    }
  } finally {
    job = { ...job, running: false };
    broadcast();
  }
  return { ...job, cancelled };
}

export { adPathBase } from './paths';

/**
 * Download de UM anúncio, direto do botão na página.
 * Arquivos: <pasta>/Anuncios/<Anunciante>/<início>_<ID>[_n].<ext> — sempre com o ID do anúncio.
 */
export async function downloadAdMedia(ad: AdRecord, what: { videos: boolean; images: boolean; covers: boolean }) {
  const s = await getSettings();
  const tasks = planFiles(ad, what);
  if (!tasks.length) throw new Error(tr('noSuchMedia'));
  const root = [s.baseFolder, tr('folder')].filter(Boolean).map((x) => sanitizeSegment(x)).join('/');
  const files: string[] = [];
  for (const t of tasks) {
    const filename = `${root}/${t.path}`;
    const id = await browser.downloads.download({ url: t.url, filename, conflictAction: 'uniquify', saveAs: false });
    await waitDownload(id);
    files.push(filename);
  }
  return { files };
}
