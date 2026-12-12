/**
 * TikTok: guarda os dados dos vídeos que a página recebe (HTML inicial + respostas /api/, via
 * meta-hook) e diz qual vídeo é o da tela ou o que está sob o mouse.
 */
import { collectItems, type TtItem } from '@/modules/tiktok/parse';
import type { TtContextRequest } from '@/modules/tiktok/context';

export default defineContentScript({
  matches: ['*://*.tiktok.com/*'],
  runAt: 'document_start',
  main() {
    const items = new Map<string, TtItem>();
    const ingest = (text: string) => {
      try {
        collectItems(JSON.parse(text), items);
      } catch {
        /* não era JSON */
      }
    };
    window.addEventListener('message', (e) => {
      if (e.source === window && e.data?.__aio === 'tt-response' && typeof e.data.text === 'string') ingest(e.data.text);
    });
    // Vídeo aberto direto (/@autor/video/<id>): os dados vêm no HTML.
    const readEmbedded = () => {
      const s = document.getElementById('__UNIVERSAL_DATA_FOR_REHYDRATION__') ?? document.getElementById('SIGI_STATE');
      if (s?.textContent) ingest(s.textContent);
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', readEmbedded);
    else readEmbedded();

    const ID = /(\d{17,21})/;
    const fromHref = (h: string | null | undefined) => /\/(?:video|photo)\/(\d{15,21})/.exec(h ?? '')?.[1];

    /** Sobe do vídeo até achar o id do item: atributo id, link /video/<id> do próprio bloco ou a URL. */
    function idFor(el: Element): string | undefined {
      let n: Element | null = el;
      for (let i = 0; n && i < 30; i++, n = n.parentElement) {
        const m = n.id && ID.exec(n.id);
        if (m && items.has(m[1])) return m[1];
        const own = fromHref(n.getAttribute('href'));
        if (own) return own;
        // Só olha links dentro do bloco se ele tiver um único vídeo (senão pegaria o vizinho).
        if (n.querySelectorAll('video').length === 1) {
          for (const a of n.querySelectorAll('a[href*="/video/"]')) {
            const id = fromHref(a.getAttribute('href'));
            if (id) return id;
          }
          for (const x of n.querySelectorAll('[id]')) {
            const m2 = ID.exec(x.id);
            if (m2 && items.has(m2[1])) return m2[1];
          }
        }
      }
      return fromHref(location.pathname);
    }

    /** O vídeo da tela: o que está tocando e mais visível. */
    function onScreen(): HTMLVideoElement | undefined {
      let best: HTMLVideoElement | undefined;
      let bestScore = 0;
      for (const v of document.querySelectorAll('video')) {
        const r = v.getBoundingClientRect();
        const vis = Math.max(0, Math.min(r.bottom, innerHeight) - Math.max(r.top, 0)) * Math.max(0, Math.min(r.right, innerWidth) - Math.max(r.left, 0));
        const score = vis * (v.paused ? 1 : 4);
        if (score > bestScore) {
          bestScore = score;
          best = v;
        }
      }
      return best;
    }

    function resolve(el: Element | null): TtItem | undefined {
      readEmbedded();
      const target = el ?? onScreen();
      const id = target ? idFor(target) : fromHref(location.pathname);
      if (id && items.has(id)) return items.get(id);
      // Página de um vídeo só: o único item conhecido.
      const pageId = fromHref(location.pathname);
      return pageId ? items.get(pageId) : undefined;
    }

    document.addEventListener('aio-tt-context', (e) => {
      const req = (e as CustomEvent<TtContextRequest>).detail;
      req.reply(resolve(req.el));
    });
  },
});
