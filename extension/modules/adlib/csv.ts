import { locale } from '@/core/i18n';
import { t } from './i18n';
import { fmtDate, runningFor } from './time';
import type { AdlibContext, AdRecord } from './types';

export interface CsvRow {
  ad: AdRecord;
  /** Caminhos dos arquivos baixados, relativos à pasta da coleta. */
  files: string[];
}

const PLATFORM: Record<string, string> = {
  FACEBOOK: 'Facebook',
  INSTAGRAM: 'Instagram',
  MESSENGER: 'Messenger',
  AUDIENCE_NETWORK: 'Audience Network',
  WHATSAPP: 'WhatsApp',
  THREADS: 'Threads',
};
const FORMAT: Record<string, () => string> = {
  VIDEO: () => t('fmtVideo'),
  IMAGE: () => t('fmtImage'),
  CAROUSEL: () => t('fmtCarousel'),
  DCO: () => t('fmtDco'),
  DPA: () => t('fmtDpa'),
  MULTI_IMAGES: () => t('fmtMultiImages'),
};

/** Colunas na ordem de leitura: quem, há quanto tempo, o quê, para onde, arquivos. */
const columns = (): [string, (r: CsvRow) => string | number][] => [
  [t('colId'), (r) => r.ad.id],
  [t('colAdvertiser'), (r) => r.ad.pageName],
  [t('colStatus'), (r) => (r.ad.isActive ? t('active') : t('statusEnded'))],
  [t('colRunningTime'), (r) => runningFor(r.ad.daysActive)],
  [t('colDays'), (r) => r.ad.daysActive],
  [t('colStart'), (r) => fmtDate(r.ad.startDate)],
  [t('colEnd'), (r) => (r.ad.isActive ? '' : fmtDate(r.ad.endDate))],
  [t('colFormat'), (r) => FORMAT[r.ad.format]?.() ?? r.ad.format],
  [t('colVariations'), (r) => r.ad.variations],
  [t('platforms'), (r) => r.ad.platforms.map((p) => PLATFORM[p] ?? p).join(', ')],
  [t('colTitle'), (r) => r.ad.title],
  [t('colText'), (r) => r.ad.body],
  [t('colCta'), (r) => r.ad.ctaText],
  [t('landingPage'), (r) => r.ad.linkUrl],
  [t('colFiles'), (r) => r.files.join(' | ')],
  [t('colAdLink'), (r) => r.ad.libraryUrl],
];

function cell(v: string | number, sep: string): string {
  const s = String(v);
  // Evita que o Excel/Sheets interprete texto como fórmula.
  const safe = typeof v === 'string' && /^[=+\-@]/.test(s) ? `'${s}` : s;
  return safe.includes('"') || safe.includes(sep) || /[\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

function exportedAt(d = new Date()): string {
  const date = d.toLocaleDateString(locale(), { day: '2-digit', month: '2-digit', year: 'numeric' });
  const time = d.toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' });
  return t('exportedAt', { date, time });
}

/**
 * Planilha em duas partes:
 *  1) cabeçalho da exportação (data, busca, país, link da biblioteca, total);
 *  2) uma linha por anúncio, os que estão há mais tempo no ar primeiro.
 * BOM UTF-8 (acentos corretos no Excel) e ";" (abre direto no Excel em português).
 */
export function buildCsv(rows: CsvRow[], ctx: AdlibContext, sep: ',' | ';' = ';'): string {
  const line = (cells: (string | number)[]) => cells.map((c) => cell(c, sep)).join(sep);
  const active = rows.filter((r) => r.ad.isActive).length;
  const meta = [
    line([t('csvTitle')]),
    line([t('exportedOn'), exportedAt()]),
    line([t('search'), ctx.label]),
    line([t('country'), ctx.country || t('allCountries')]),
    line([t('libraryLink'), ctx.url]),
    line([t('ads'), t('adsCount', { n: rows.length, active })]),
    '',
  ];
  const sorted = [...rows].sort((a, b) => b.ad.daysActive - a.ad.daysActive);
  const cols = columns();
  const head = line(cols.map(([h]) => h));
  const body = sorted.map((r) => line(cols.map(([, f]) => f(r))));
  return '﻿' + [...meta, head, ...body].join('\r\n') + '\r\n';
}
