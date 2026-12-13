import { browser } from 'wxt/browser';
import type { BatchProgress, Msg } from '@/core/messages';
import { strings } from '@/core/i18n';
import { initLang } from '@/core/settings';
import { downloadImage, downloadMany, imageAsPng } from '@/modules/images/service';
import { cancelJob, downloadAdMedia, downloadAds } from '@/modules/adlib/service';
import { downloadFiles, igAdData } from '@/modules/instagram/service';
import { exitMobile, mobileState, openMobile, startMobile } from '@/modules/mobile/service';
import { pageShot } from '@/modules/shot/service';
import { speedGet, speedSet, startSpeed } from '@/modules/speed/service';
import { startUnblock, unblockSet } from '@/modules/guard/unblock-service';
import { startDetection } from '@/modules/video/detect';
import {
  cancelVideoJob,
  clearFinishedJobs,
  downloadBest,
  downloadWithFallback,
  downloadMediaItem,
  bestLabel,
  getJobs,
  handleOffscreenMessage,
  listVideos,
} from '@/modules/video/service';
import type { FromOffscreen } from '@/modules/video/types';

const t = strings({
  en: { noTab: 'No tab', unknownMessage: 'Unknown message' },
  pt: { noTab: 'Sem aba', unknownMessage: 'Mensagem desconhecida' },
  de: { noTab: 'Kein Tab', unknownMessage: 'Unbekannte Nachricht' },
});

const HANDLED = new Set([
  'download-image', 'download-images', 'image-as-png', 'open-tab',
  'adlib-download', 'adlib-download-one', 'adlib-cancel',
  'download-files', 'ig-ad-data', 'page-shot', 'open-options', 'mobile-open', 'mobile-exit', 'mobile-state', 'speed-set', 'speed-get', 'unblock-set', 'tt-download',
  'video-list', 'video-download', 'video-download-best', 'video-list-self', 'video-download-self', 'video-cancel', 'video-clear',
]);

export default defineBackground(() => {
  void initLang();
  startDetection();
  startMobile();
  startSpeed();
  startUnblock();

  browser.runtime.onMessage.addListener((msg: Msg, sender, sendResponse) => {
    if (handleOffscreenMessage(msg as unknown as FromOffscreen)) return;
    if (!HANDLED.has(msg?.type)) return;
    handle(msg, sender).then(
      (r) => sendResponse({ ok: true, ...r }),
      (e) => sendResponse({ ok: false, error: String((e as Error)?.message ?? e) }),
    );
    return true; // resposta assíncrona
  });
});

async function handle(msg: Msg, sender: { tab?: { id?: number; url?: string; title?: string } }): Promise<Record<string, unknown>> {
  switch (msg.type) {
    case 'download-image':
      return downloadImage(msg);
    case 'download-images':
      return downloadMany(msg.items, msg.format, msg.pageUrl, (done, failed, total) => {
        const p: BatchProgress = { type: 'batch-progress', done, failed, total };
        browser.runtime.sendMessage(p).catch(() => {}); // popup pode ter fechado
      });
    case 'image-as-png':
      return { dataUrl: await imageAsPng(msg) };
    case 'open-tab':
      await browser.tabs.create({ url: msg.url });
      return {};
    case 'adlib-download':
      // Não espera terminar: o progresso chega à doca da página por 'adlib-progress'.
      downloadAds(msg.ads, msg.context, msg.options, sender.tab?.id).catch((e) => console.warn('[AIO] anúncios', e));
      return { started: true };
    case 'adlib-cancel':
      cancelJob();
      return {};
    case 'video-list':
      return { items: await listVideos(msg.tabId), jobs: getJobs() };
    case 'video-download':
      return { job: await downloadMediaItem(msg.tabId, msg.key, msg.variantUrl) };
    case 'video-download-best':
      if (sender.tab?.id == null) throw new Error(t('noTab'));
      return { job: await downloadBest(sender.tab.id, msg.src, msg.player) };
    case 'video-list-self': {
      if (sender.tab?.id == null) throw new Error(t('noTab'));
      const items = (await listVideos(sender.tab.id)).filter((v) => !v.hidden);
      return { items: items.map((v) => ({ key: v.key, label: bestLabel(v), blocked: !!v.blocked, note: v.note ?? '', mergesAudio: !!v.mergesAudio })) };
    }
    case 'video-download-self':
      if (sender.tab?.id == null) throw new Error(t('noTab'));
      return { job: await downloadMediaItem(sender.tab.id, msg.key, msg.variant) };
    case 'adlib-download-one':
      return downloadAdMedia(msg.ad, { videos: msg.videos, images: msg.images, covers: msg.covers });
    case 'page-shot':
      if (sender.tab?.id == null) throw new Error(t('noTab'));
      return pageShot(sender.tab.id, msg.mode);
    case 'tt-download': {
      const job = await downloadWithFallback(msg.urls, 'https://www.tiktok.com/', msg.label, msg.pathBase, sender.tab?.id);
      return { filename: job.filename };
    }
    case 'speed-set':
      if (sender.tab?.id == null) throw new Error(t('noTab'));
      return speedSet(sender.tab.id, msg.rate);
    case 'speed-get':
      return sender.tab?.id != null ? speedGet(sender.tab.id) : { rate: 1, timers: true };
    case 'unblock-set':
      if (sender.tab?.id == null) throw new Error(t('noTab'));
      return unblockSet(sender.tab.id, sender.tab.url, msg.on);
    case 'mobile-open':
      if (sender.tab?.id == null) throw new Error(t('noTab'));
      return openMobile(sender.tab.id);
    case 'mobile-exit':
      if (sender.tab?.id != null) await exitMobile(sender.tab.id);
      return {};
    case 'mobile-state':
      return sender.tab?.id != null ? mobileState(sender.tab.id) : { active: false };
    case 'open-options':
      await browser.runtime.openOptionsPage();
      return {};
    case 'download-files':
      return downloadFiles(msg.files);
    case 'ig-ad-data':
      return igAdData(msg.adId, msg.adLink, msg.mobile);
    case 'video-cancel':
      cancelVideoJob(msg.id);
      return {};
    case 'video-clear':
      clearFinishedJobs();
      return {};
    default:
      throw new Error(t('unknownMessage'));
  }
}
