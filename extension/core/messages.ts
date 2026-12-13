import { browser } from 'wxt/browser';
import { strings } from './i18n';
import type { AdlibContext, AdlibDownloadOptions, AdRecord } from '@/modules/adlib/types';

const t = strings({
  en: { extUpdated: 'The extension was updated: reload the page.', noReply: 'Failed: no response from the background' },
  pt: { extUpdated: 'A extensão foi atualizada: recarregue a página.', noReply: 'Falha sem resposta do background' },
  de: { extUpdated: 'Die Erweiterung wurde aktualisiert: lade die Seite neu.', noReply: 'Fehler: keine Antwort vom Hintergrundprozess' },
});

export type ImageFormat = 'original' | 'png' | 'jpg' | 'webp';

export type Msg =
  | { type: 'download-image'; url: string; dataUrl?: string; format: ImageFormat; pageUrl?: string; pathBase?: string }
  | { type: 'download-images'; items: { url: string }[]; format: ImageFormat; pageUrl?: string }
  | { type: 'image-as-png'; url: string; dataUrl?: string }
  | { type: 'open-tab'; url: string }
  | { type: 'adlib-download'; ads: AdRecord[]; context: AdlibContext; options: AdlibDownloadOptions }
  | { type: 'adlib-cancel' }
  | { type: 'video-list'; tabId: number }
  | { type: 'video-download'; tabId: number; key: string; variantUrl?: string }
  | { type: 'video-download-best'; src?: string; player?: string }
  | { type: 'video-list-self' }
  | { type: 'video-download-self'; key: string; variant?: string }
  | { type: 'adlib-download-one'; ad: AdRecord; videos: boolean; images: boolean; covers: boolean }
  | { type: 'download-files'; files: { url: string; pathBase: string; ext?: string }[] }
  | { type: 'ig-ad-data'; adId?: string; adLink?: string; mobile?: boolean }
  | { type: 'page-shot'; mode: 'full' | 'visible' }
  | { type: 'open-options' }
  | { type: 'tt-download'; urls: string[]; pathBase: string; label: string }
  | { type: 'speed-set'; rate: number }
  | { type: 'speed-get' }
  | { type: 'unblock-set'; on: boolean }
  | { type: 'mobile-open' }
  | { type: 'mobile-exit' }
  | { type: 'mobile-state' }
  | { type: 'video-cancel'; id: string }
  | { type: 'video-clear' };

export type BatchProgress = { type: 'batch-progress'; done: number; failed: number; total: number };

export interface Reply {
  ok: boolean;
  error?: string;
  [k: string]: unknown;
}

/** Envia uma mensagem ao background e lança erro se ele responder com falha. */
export async function send<T extends Reply = Reply>(msg: Msg): Promise<T> {
  let r: T | undefined;
  try {
    r = (await browser.runtime.sendMessage(msg)) as T | undefined;
  } catch (e) {
    const m = String((e as Error)?.message ?? e);
    if (m.includes('context invalidated')) throw new Error(t('extUpdated'));
    throw e;
  }
  if (!r?.ok) throw new Error(r?.error ?? t('noReply'));
  return r;
}
