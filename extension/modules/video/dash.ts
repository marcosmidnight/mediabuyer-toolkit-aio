/**
 * Leitor de manifestos DASH (ISO/IEC 23009-1). Precisa de DOMParser: roda no offscreen.
 * Suporta SegmentTemplate (com ou sem SegmentTimeline), SegmentList e SegmentBase/arquivo único.
 */
import { t } from './i18n';

export interface ByteRange {
  offset: number;
  length: number;
}

export interface DashPart {
  url: string;
  range?: ByteRange;
}

export interface DashRep {
  id: string;
  kind: 'video' | 'audio';
  mimeType: string;
  codecs: string;
  bandwidth: number;
  width?: number;
  height?: number;
  lang?: string;
  /** Inicialização + trechos (ou um arquivo único inteiro). */
  init?: DashPart;
  segments: DashPart[];
}

export interface DashManifest {
  isLive: boolean;
  drm: boolean;
  duration: number;
  videos: DashRep[];
  audios: DashRep[];
  multiPeriod: boolean;
}

/** PT1H2M3.5S -> segundos */
export function isoDuration(s: string | null | undefined): number {
  if (!s) return 0;
  const m = /P(?:(\d+(?:\.\d+)?)D)?(?:T(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?)?/.exec(s);
  if (!m) return 0;
  return (Number(m[1] ?? 0) * 86400) + (Number(m[2] ?? 0) * 3600) + (Number(m[3] ?? 0) * 60) + Number(m[4] ?? 0);
}

function parseRange(r: string | null): ByteRange | undefined {
  if (!r) return undefined;
  const [a, b] = r.split('-').map(Number);
  return Number.isFinite(a) && Number.isFinite(b) ? { offset: a, length: b - a + 1 } : undefined;
}

/** Substitui $RepresentationID$, $Number%05d$, $Time$, $Bandwidth$. */
export function fillTemplate(tpl: string, vars: Record<string, string | number>): string {
  return tpl.replace(/\$(\w*)(?:%0(\d+)d)?\$/g, (_, name: string, width?: string) => {
    if (name === '') return '$';
    const v = vars[name];
    if (v === undefined) return `$${name}$`;
    return width ? String(v).padStart(Number(width), '0') : String(v);
  });
}

const kids = (el: Element, tag: string) => [...el.children].filter((c) => c.localName === tag);
const kid = (el: Element | null | undefined, tag: string) => (el ? kids(el, tag)[0] : undefined);

function baseUrlOf(el: Element, parentBase: string): string {
  const b = kid(el, 'BaseURL')?.textContent?.trim();
  return b ? new URL(b, parentBase).href : parentBase;
}

/** Atributo herdado: Representation > AdaptationSet. */
function attr(rep: Element, as: Element, name: string): string | null {
  return rep.getAttribute(name) ?? as.getAttribute(name);
}

/** Lista de trechos de uma Representation. */
function buildParts(rep: Element, as: Element, period: Element, base: string, periodDuration: number, vars: { id: string; bw: number }): Pick<DashRep, 'init' | 'segments'> {
  // SegmentTemplate pode estar na Representation, no AdaptationSet ou no Period (herança).
  const tplEls = [kid(rep, 'SegmentTemplate'), kid(as, 'SegmentTemplate'), kid(period, 'SegmentTemplate')].filter(Boolean) as Element[];
  if (tplEls.length) {
    const get = (n: string) => tplEls.map((e) => e.getAttribute(n)).find((v) => v != null) ?? null;
    const timescale = Number(get('timescale') ?? 1);
    const startNumber = Number(get('startNumber') ?? 1);
    const media = get('media');
    const initT = get('initialization');
    if (!media) throw new Error(t('templateNoMedia'));
    const v = { RepresentationID: vars.id, Bandwidth: vars.bw };
    const init = initT ? { url: new URL(fillTemplate(initT, v), base).href } : undefined;
    const segments: DashPart[] = [];
    const timeline = tplEls.map((e) => kid(e, 'SegmentTimeline')).find(Boolean);
    if (timeline) {
      let t = 0;
      let n = startNumber;
      for (const s of kids(timeline, 'S')) {
        if (s.getAttribute('t') != null) t = Number(s.getAttribute('t'));
        const d = Number(s.getAttribute('d'));
        let r = Number(s.getAttribute('r') ?? 0);
        if (r < 0) {
          // r=-1: repete até o fim do período
          r = Math.max(0, Math.ceil((periodDuration * timescale - t) / d) - 1);
        }
        for (let i = 0; i <= r; i++) {
          segments.push({ url: new URL(fillTemplate(media, { ...v, Time: t, Number: n }), base).href });
          t += d;
          n++;
        }
      }
    } else {
      const dur = Number(get('duration'));
      if (!dur || !periodDuration) throw new Error(t('cantCountSegments'));
      const count = Math.ceil(periodDuration / (dur / timescale) - 1e-9);
      for (let i = 0; i < count; i++) {
        segments.push({ url: new URL(fillTemplate(media, { ...v, Number: startNumber + i, Time: i * dur }), base).href });
      }
    }
    return { init, segments };
  }

  const list = kid(rep, 'SegmentList') ?? kid(as, 'SegmentList');
  if (list) {
    const ini = kid(list, 'Initialization');
    const init = ini
      ? { url: new URL(ini.getAttribute('sourceURL') ?? '', base).href, range: parseRange(ini.getAttribute('range')) }
      : undefined;
    const segments = kids(list, 'SegmentURL').map((s) => ({
      url: new URL(s.getAttribute('media') ?? '', base).href,
      range: parseRange(s.getAttribute('mediaRange')),
    }));
    return { init, segments };
  }

  // SegmentBase ou só BaseURL: o arquivo inteiro já é init + todos os fragmentos.
  return { segments: [{ url: base }] };
}

export function parseMpd(xml: string, mpdUrl: string): DashManifest {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const mpd = doc.documentElement;
  if (!mpd || mpd.localName !== 'MPD') throw new Error(t('invalidDash'));
  const isLive = mpd.getAttribute('type') === 'dynamic';
  const periods = kids(mpd, 'Period');
  const period = periods[0];
  if (!period) throw new Error(t('noPeriod'));
  const mpdBase = baseUrlOf(mpd, mpdUrl);
  const periodBase = baseUrlOf(period, mpdBase);
  const duration = isoDuration(period.getAttribute('duration')) || isoDuration(mpd.getAttribute('mediaPresentationDuration'));

  let drm = false;
  const videos: DashRep[] = [];
  const audios: DashRep[] = [];
  for (const as of kids(period, 'AdaptationSet')) {
    const asBase = baseUrlOf(as, periodBase);
    if (kids(as, 'ContentProtection').length) drm = true;
    for (const rep of kids(as, 'Representation')) {
      if (kids(rep, 'ContentProtection').length) drm = true;
      const mimeType = attr(rep, as, 'mimeType') ?? '';
      const ct = as.getAttribute('contentType') ?? mimeType.split('/')[0];
      const kind = ct === 'video' ? 'video' : ct === 'audio' ? 'audio' : null;
      if (!kind) continue; // legendas, imagens etc.
      const id = rep.getAttribute('id') ?? String(videos.length + audios.length);
      const bw = Number(rep.getAttribute('bandwidth') ?? 0);
      const base = baseUrlOf(rep, asBase);
      let parts: Pick<DashRep, 'init' | 'segments'>;
      try {
        parts = buildParts(rep, as, period, base, duration, { id, bw });
      } catch {
        continue;
      }
      const r: DashRep = {
        id,
        kind,
        mimeType,
        codecs: attr(rep, as, 'codecs') ?? '',
        bandwidth: bw,
        width: Number(attr(rep, as, 'width')) || undefined,
        height: Number(attr(rep, as, 'height')) || undefined,
        lang: as.getAttribute('lang') ?? undefined,
        ...parts,
      };
      (kind === 'video' ? videos : audios).push(r);
    }
  }
  videos.sort((a, b) => (b.height ?? 0) - (a.height ?? 0) || b.bandwidth - a.bandwidth);
  audios.sort((a, b) => b.bandwidth - a.bandwidth);
  return { isLive, drm, duration, videos, audios, multiPeriod: periods.length > 1 };
}
