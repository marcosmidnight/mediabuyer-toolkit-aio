/** Download de trechos com repetição, concorrência e progresso (roda no offscreen). */
import { t } from './i18n';

export interface Progress {
  phase: 'preparando' | 'baixando' | 'juntando';
  done: number;
  total: number;
  bytes: number;
}

export interface Part {
  url: string;
  range?: { offset: number; length: number };
}

/**
 * Servidores que ignoram "Range" devolvem o arquivo inteiro (200 em vez de 206).
 * Nesse caso guarda o arquivo uma vez e recorta os pedaços daqui.
 */
const wholeFiles = new Map<string, Promise<Uint8Array>>();

export async function fetchBytes(url: string, range?: Part['range'], signal?: AbortSignal): Promise<Uint8Array> {
  const whole = range && wholeFiles.get(url);
  if (whole) return (await whole).subarray(range.offset, range.offset + range.length);
  const headers: Record<string, string> = {};
  if (range) headers.Range = `bytes=${range.offset}-${range.offset + range.length - 1}`;
  let lastErr: unknown;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const r = await fetch(url, { headers, credentials: 'include', signal });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      if (range && r.status === 200) {
        let p = wholeFiles.get(url);
        if (!p) {
          p = r.arrayBuffer().then((b) => new Uint8Array(b));
          wholeFiles.set(url, p);
          setTimeout(() => wholeFiles.delete(url), 10 * 60_000); // não segura memória para sempre
        } else void r.body?.cancel();
        return (await p).subarray(range.offset, range.offset + range.length);
      }
      return new Uint8Array(await r.arrayBuffer());
    } catch (e) {
      if (signal?.aborted) throw new Error(t('canceled'));
      lastErr = e;
      await new Promise((res) => setTimeout(res, 500 * 2 ** attempt));
    }
  }
  throw new Error(t('segmentFailed', { msg: String((lastErr as Error)?.message ?? lastErr) }));
}

export async function fetchText(url: string, signal?: AbortSignal): Promise<{ text: string; url: string }> {
  const r = await fetch(url, { credentials: 'include', signal });
  if (!r.ok) throw new Error(t('manifestHttp', { status: r.status }));
  return { text: await r.text(), url: r.url || url };
}

/** Contador de progresso compartilhado entre várias faixas. */
export class Counter {
  done = 0;
  total = 0;
  bytes = 0;
  constructor(private onProgress: (p: Progress) => void) {}
  phase(phase: Progress['phase']) {
    this.onProgress({ phase, done: this.done, total: this.total, bytes: this.bytes });
  }
  tick(n: number) {
    this.done++;
    this.bytes += n;
    this.phase('baixando');
  }
  addBytes(n: number) {
    this.bytes += n;
    this.phase('baixando');
  }
}

/** Baixa uma lista de trechos mantendo a ordem. `transform` permite decifrar cada um. */
export async function downloadParts(
  parts: Part[],
  counter: Counter,
  signal?: AbortSignal,
  transform?: (data: Uint8Array, index: number) => Promise<Uint8Array>,
  concurrency = 6,
): Promise<Uint8Array[]> {
  const out: Uint8Array[] = new Array(parts.length);
  let next = 0;
  const worker = async () => {
    while (next < parts.length) {
      if (signal?.aborted) throw new Error(t('canceled'));
      const i = next++;
      let data = await fetchBytes(parts[i].url, parts[i].range, signal);
      if (transform) data = await transform(data, i);
      out[i] = data;
      counter.tick(data.byteLength);
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, parts.length) }, worker));
  return out;
}

/** Baixa um arquivo inteiro contando bytes (para arquivos grandes sem trechos). */
export async function fetchWhole(url: string, counter: Counter, signal?: AbortSignal): Promise<Uint8Array> {
  const r = await fetch(url, { credentials: 'include', signal });
  if (!r.ok || !r.body) throw new Error(`HTTP ${r.status}`);
  const reader = r.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    size += value.byteLength;
    counter.addBytes(value.byteLength);
  }
  const out = new Uint8Array(size);
  let o = 0;
  for (const c of chunks) {
    out.set(c, o);
    o += c.byteLength;
  }
  return out;
}
