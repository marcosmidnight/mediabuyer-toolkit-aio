import { getSettings, initLang } from '@/core/settings';
import { onFeedArea } from '@/modules/fb/dom';
import { watchSpotlight } from '@/modules/fbads/spotlight';
import { runWarmStep, watchWarmStop } from '@/modules/warm/engine';

/**
 * Feed e buscas do Facebook: destaque de anúncios e o passo da vez do aquecimento.
 * A Biblioteca de Anúncios tem interface própria (adlib.content) e fica de fora.
 */
export default defineContentScript({
  matches: ['*://*.facebook.com/*'],
  runAt: 'document_idle',
  main() {
    if (!onFeedArea()) return;
    void (async () => {
      await initLang();
      const s = await getSettings();
      watchSpotlight(s.adSpotlight);
      watchWarmStop();
      // O aquecimento é uma máquina de estado: cada carregamento cumpre um passo.
      void runWarmStep();
    })();
  },
});
