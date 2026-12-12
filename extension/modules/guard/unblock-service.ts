/**
 * Background: desbloqueio (botão direito, copiar, atalhos, DevTools) por site.
 * Precisa rodar antes dos scripts da página, então vira um content script registrado só para os
 * sites escolhidos; ao ligar, também é injetado na hora na aba atual.
 */
import { browser } from 'wxt/browser';
import { strings } from '@/core/i18n';
import { getSettings, onSettingsChanged, saveSettings } from '@/core/settings';

const t = strings({
  en: { cantUnblock: 'This page can’t be unblocked' },
  pt: { cantUnblock: 'Esta página não pode ser desbloqueada' },
  de: { cantUnblock: 'Diese Seite kann nicht entsperrt werden' },
});

const ID = 'aio-unblock';
const norm = (h: string) => h.trim().toLowerCase().replace(/^www\./, '');

async function sync() {
  const { unblockSites } = await getSettings();
  const matches = [...new Set(unblockSites.map(norm).filter(Boolean))].flatMap((d) => [`*://${d}/*`, `*://*.${d}/*`]);
  await browser.scripting.unregisterContentScripts({ ids: [ID] }).catch(() => {});
  if (!matches.length) return;
  await browser.scripting
    .registerContentScripts([{ id: ID, js: ['unblock.js'], matches, allFrames: true, runAt: 'document_start', world: 'MAIN', persistAcrossSessions: true }])
    .catch((e) => console.warn('[AIO] desbloqueio', e));
}

export function hostOf(url?: string) {
  try {
    return norm(new URL(url ?? '').hostname);
  } catch {
    return '';
  }
}

export async function unblockSet(tabId: number, url: string | undefined, on: boolean) {
  const host = hostOf(url);
  if (!host) throw new Error(t('cantUnblock'));
  const s = await getSettings();
  const rest = s.unblockSites.filter((d) => norm(d) !== host);
  await saveSettings({ unblockSites: on ? [...rest, host] : rest });
  await sync();
  if (on) await browser.scripting.executeScript({ target: { tabId, allFrames: true }, files: ['/unblock.js'], world: 'MAIN' }).catch(() => {});
  return { on, host };
}

export function startUnblock() {
  void sync();
  onSettingsChanged(() => void sync());
}
