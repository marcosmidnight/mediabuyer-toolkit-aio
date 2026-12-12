import { strings } from './i18n';
import type { Settings } from './settings';

const t = strings({
  en: { file: 'file' },
  pt: { file: 'arquivo' },
  de: { file: 'Datei' },
});

const KNOWN_EXT = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'avif', 'svg', 'bmp', 'ico', 'tif', 'tiff', 'mp4', 'webm', 'mov', 'm4a', 'mp3'];

const MIME_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/avif': 'avif',
  'image/svg+xml': 'svg',
  'image/bmp': 'bmp',
  'image/x-icon': 'ico',
  'image/vnd.microsoft.icon': 'ico',
  'image/tiff': 'tif',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/quicktime': 'mov',
  'audio/mp4': 'm4a',
  'audio/mpeg': 'mp3',
};

export function extFromMime(mime: string | undefined | null): string | undefined {
  if (!mime) return undefined;
  return MIME_EXT[mime.split(';')[0].trim().toLowerCase()];
}

export function extFromUrl(url: string): string | undefined {
  try {
    if (url.startsWith('data:')) return extFromMime(url.slice(5).split(/[;,]/)[0]);
    const u = new URL(url);
    const last = u.pathname.split('/').pop() ?? '';
    const m = last.match(/\.([a-z0-9]{2,5})$/i);
    const norm = (e: string) => (e === 'jpeg' ? 'jpg' : e === 'tiff' ? 'tif' : e);
    if (m && KNOWN_EXT.includes(m[1].toLowerCase())) return norm(m[1].toLowerCase());
    const f = (u.searchParams.get('format') ?? u.searchParams.get('fm') ?? '').toLowerCase();
    if (f && KNOWN_EXT.includes(f)) return norm(f);
  } catch {
    /* URL inválida */
  }
  return undefined;
}

/** Descobre a extensão pelos primeiros bytes do arquivo. */
export function sniffExt(bytes: Uint8Array): string | undefined {
  const b = bytes;
  const ascii = (from: number, len: number) => String.fromCharCode(...b.subarray(from, from + len));
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg';
  if (b[0] === 0x89 && ascii(1, 3) === 'PNG') return 'png';
  if (ascii(0, 4) === 'GIF8') return 'gif';
  if (ascii(0, 4) === 'RIFF' && ascii(8, 4) === 'WEBP') return 'webp';
  if (ascii(4, 4) === 'ftyp') {
    const brand = ascii(8, 4);
    if (brand === 'avif' || brand === 'avis') return 'avif';
    return 'mp4';
  }
  if (ascii(0, 2) === 'BM') return 'bmp';
  const head = ascii(0, 256).trimStart().toLowerCase();
  if (head.startsWith('<svg') || (head.startsWith('<?xml') && head.includes('<svg'))) return 'svg';
  return undefined;
}

export function baseNameFromUrl(url: string): string {
  try {
    if (url.startsWith('data:') || url.startsWith('blob:')) return '';
    const last = new URL(url).pathname.split('/').pop() ?? '';
    let name = last;
    try {
      name = decodeURIComponent(last);
    } catch {
      /* mantém como está */
    }
    return name.replace(/\.[a-z0-9]{2,5}$/i, '');
  } catch {
    return '';
  }
}

// Escrito com escapes (\\u…) dentro de texto: U+FFFE/U+FFFF crus no arquivo fazem o Chrome
// recusar a extensão inteira ("content script isn't UTF-8 encoded").
const INVISIBLE = new RegExp('[\\p{Cc}\\p{Cf}\\p{Co}\\p{Cs}\\uFFFD\\uFFFE\\uFFFF]', 'gu');

export function sanitizeSegment(s: string, max = 80): string {
  const clean = s
    .normalize('NFC')
    // Caracteres invisíveis/de controle, uso privado, "�" e não-caracteres: o Chrome recusa o nome.
    .replace(INVISIBLE, '')
    .replace(/[\\/:*?"<>|]/g, '_')
    .replace(/\s+/g, ' ')
    .replace(/^[.\s~]+|[.\s]+$/g, '')
    .slice(0, max)
    .replace(/[.\s]+$/g, '');
  return clean || '_';
}

export function siteFromUrl(url: string | undefined): string {
  try {
    return new URL(url ?? '').hostname.replace(/^www\./, '') || 'site';
  } catch {
    return 'site';
  }
}

function pad(n: number) {
  return String(n).padStart(2, '0');
}

export function today(d = new Date()): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function nowTime(d = new Date()): string {
  return `${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
}

/** Monta o caminho final (relativo à pasta Downloads) a partir do modelo das configurações. */
export function buildPath(s: Settings, vars: { site: string; name: string; ext: string }): string {
  const filled = s.template.replace(/\{(\w+)\}/g, (_, k: string) => {
    switch (k) {
      case 'site':
        return vars.site;
      case 'date':
        return today();
      case 'time':
        return nowTime();
      case 'name':
        return vars.name;
      default:
        return '';
    }
  });
  const segs = [s.baseFolder, ...filled.split('/')]
    .map((x) => x.trim())
    .filter((x) => x && x !== '.' && x !== '..')
    .map((x) => sanitizeSegment(x));
  if (segs.length === 0) segs.push(sanitizeSegment(vars.name || t('file')));
  return `${segs.join('/')}.${vars.ext}`;
}
