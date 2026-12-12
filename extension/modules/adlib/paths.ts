import { sanitizeSegment } from '@/core/naming';
import { t } from './i18n';
import type { AdRecord } from './types';

/** Caminho-base (sem extensão) dos arquivos de um anúncio: Anuncios/<Anunciante>/<início>_<ID>. */
export function adPathBase(ad: Pick<AdRecord, 'pageName' | 'startDate' | 'id'>): string {
  return `${t('folder')}/${sanitizeSegment(ad.pageName, 60)}/${ad.startDate || t('noDate')}_${ad.id}`;
}
