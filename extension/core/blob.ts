/** Utilidades de arquivo que funcionam no service worker (sem DOM). */
import { strings } from './i18n';

const t = strings({
  en: { emptyFile: 'Empty file' },
  pt: { emptyFile: 'Arquivo vazio' },
  de: { emptyFile: 'Leere Datei' },
});

export async function fetchBlob(url: string): Promise<Blob> {
  const r = await fetch(url, { credentials: 'include' });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const blob = await r.blob();
  if (blob.size === 0) throw new Error(t('emptyFile'));
  return blob;
}

export async function blobToDataUrl(blob: Blob, mime?: string): Promise<string> {
  const buf = new Uint8Array(await blob.arrayBuffer());
  let bin = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < buf.length; i += CHUNK) {
    bin += String.fromCharCode(...buf.subarray(i, i + CHUNK));
  }
  return `data:${mime || blob.type || 'application/octet-stream'};base64,${btoa(bin)}`;
}

export async function dataUrlToBlob(dataUrl: string): Promise<Blob> {
  return (await fetch(dataUrl)).blob();
}

export async function headBytes(blob: Blob, n = 512): Promise<Uint8Array> {
  return new Uint8Array(await blob.slice(0, n).arrayBuffer());
}
