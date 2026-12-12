import { locale } from '@/core/i18n';
import { t } from './i18n';

/** "12 dias", "3 meses", "1 ano e 2 meses": tempo de veiculação legível, no idioma da interface. */
export function runningFor(days: number): string {
  if (days <= 0) return t('sinceToday');
  if (days < 31) return t('durDays', { n: days });
  const months = Math.max(1, Math.floor(days / 30.44));
  if (months < 12) return t('durMonths', { n: months });
  return t('durYears', { y: Math.floor(months / 12), m: months % 12 });
}

/** AAAA-MM-DD -> data curta no formato do idioma (DD/MM/AAAA em pt-BR). */
export function fmtDate(iso: string): string {
  if (!iso) return '';
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString(locale(), { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' });
}
