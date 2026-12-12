/**
 * Roda no mundo da página, antes de qualquer script dela, em todas as páginas e iframes:
 *
 * 1. Shadow DOM: players que escondem o <video> numa sombra fechada (VTurb e outros) ficam
 *    invisíveis para o botão da AIO. Quando um <video> aparece numa sombra fechada, o hospedeiro
 *    (visível no documento) ganha data-aio-video. A sombra continua fechada para o site.
 * 2. Velocidade universal (modules/speed/page.ts): relógio, timers e mídia da página.
 */
import { installSpeed } from '@/modules/speed/page';

export default defineContentScript({
  matches: ['<all_urls>'],
  allFrames: true,
  matchAboutBlank: true,
  runAt: 'document_start',
  world: 'MAIN',
  main() {
    const roots = new Set<ShadowRoot>();
    const speed = installSpeed(roots);
    const orig = Element.prototype.attachShadow;
    const mark = (root: ShadowRoot) => {
      // Sobe até o hospedeiro que está no documento (sombras podem estar aninhadas).
      let host: Element | null = root.host;
      while (host) {
        host.setAttribute('data-aio-video', '');
        const r = host.getRootNode();
        host = r instanceof ShadowRoot ? r.host : null;
      }
    };
    const patched = function attachShadow(this: Element, init: ShadowRootInit) {
      const root = orig.call(this, init);
      roots.add(root);
      speed.hookRoot(root);
      if (init?.mode === 'closed') {
        const check = () => {
          if (root.querySelector('video')) {
            mark(root);
            return true;
          }
          return false;
        };
        if (!check()) {
          const mo = new MutationObserver(() => check() && mo.disconnect());
          mo.observe(root, { childList: true, subtree: true });
        }
      }
      return root;
    };
    Object.defineProperty(patched, 'toString', { value: () => Function.prototype.toString.call(orig), configurable: true, writable: true });
    Element.prototype.attachShadow = patched;
  },
});
