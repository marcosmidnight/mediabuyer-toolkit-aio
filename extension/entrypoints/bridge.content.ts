/**
 * Ponte isolada, desde o início de cada página e iframe:
 * - leva a velocidade da aba (guardada no background) até o mundo da página;
 * - liga o anti-redirecionamento na janela principal.
 */
import { browser } from 'wxt/browser';
import { startRedirectGuard } from '@/modules/guard/redirect';

export default defineContentScript({
  matches: ['<all_urls>'],
  allFrames: true,
  runAt: 'document_start',
  main() {
    const toPage = (rate: number, timers: boolean) => document.dispatchEvent(new CustomEvent('aio:speed', { detail: `${rate}|${timers ? 1 : 0}` }));
    browser.runtime
      .sendMessage({ type: 'speed-get' })
      .then((r: { ok?: boolean; rate?: number; timers?: boolean } | undefined) => {
        if (r?.ok && r.rate && r.rate !== 1) toPage(r.rate, r.timers !== false);
      })
      .catch(() => {});
    browser.runtime.onMessage.addListener((msg: { type?: string; rate?: number; timers?: boolean }) => {
      if (msg?.type === 'aio-speed') toPage(msg.rate ?? 1, msg.timers !== false);
    });
    startRedirectGuard();
  },
});
