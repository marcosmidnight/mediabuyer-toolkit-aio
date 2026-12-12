import { initLang } from '@/core/settings';
import { startDock } from '@/modules/dock/dock';

/** Barra fixa da AIO (só na janela principal da aba, não dentro de iframes). */
export default defineContentScript({
  matches: ['<all_urls>'],
  runAt: 'document_idle',
  main() {
    // O idioma precisa estar carregado antes de a barra desenhar qualquer texto.
    void initLang().then(startDock);
  },
});
