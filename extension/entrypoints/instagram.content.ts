/**
 * Instagram: guarda os dados dos posts que a página recebe (via meta-hook) e responde ao botão
 * flutuante qual post/slide está sob o mouse. As ações (baixar, copiar dados) ficam no hover.
 */
import { parseResponseText } from '@/modules/adlib/parse';
import { collectPosts, fileKey, type IgPost } from '@/modules/instagram/parse';
import type { IgContextRequest } from '@/modules/instagram/context';

export default defineContentScript({
  matches: ['*://www.instagram.com/*'],
  runAt: 'document_start',
  main() {
    const posts = new Map<string, IgPost>();
    const byKey = new Map<string, { code: string; index: number }>();

    function index() {
      byKey.clear();
      for (const p of posts.values()) p.items.forEach((m, i) => m.keys.forEach((k) => byKey.set(k, { code: p.code, index: i })));
    }
    function ingestText(text: string) {
      for (const j of parseResponseText(text)) collectPosts(j, posts);
      index();
    }

    // Respostas GraphQL (feed, perfil, post aberto…), repassadas pelo meta-hook no mundo da página.
    window.addEventListener('message', (e) => {
      if (e.source === window && e.data?.__aio === 'ig-response' && typeof e.data.text === 'string') ingestText(e.data.text);
    });
    // Primeira leva: vem embutida no HTML.
    const readEmbedded = () =>
      document.querySelectorAll('script[type="application/json"]').forEach((s) => {
        const t = s.textContent ?? '';
        if (t.includes('image_versions2')) ingestText(t);
      });
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', readEmbedded);
    else readEmbedded();

    const codeFromHref = (h: string | null) => /\/(?:p|reel|reels|tv)\/([\w-]+)/.exec(h ?? '')?.[1];

    /** Slide visível do carrossel: o ponto indicador com cor diferente dos demais. */
    function activeDot(scope: Element, total: number): number | undefined {
      for (const d of scope.querySelectorAll('div')) {
        const kids = [...d.children] as HTMLElement[];
        if (kids.length !== total || total < 2) continue;
        if (!kids.every((k) => {
          const r = k.getBoundingClientRect();
          return r.width > 0 && r.width <= 10 && r.height <= 10;
        })) continue;
        const colors = kids.map((k) => getComputedStyle(k).backgroundColor);
        const odd = colors.findIndex((c) => colors.filter((x) => x === c).length === 1);
        if (odd >= 0) return odd;
      }
      return undefined;
    }

    function resolve(el: Element): { post: IgPost; index: number } | undefined {
      // 1) A própria imagem identifica o post e o slide.
      const img = el instanceof HTMLImageElement ? el : el.querySelector?.('img');
      const hit = img ? byKey.get(fileKey((img as HTMLImageElement).currentSrc || (img as HTMLImageElement).src)) : undefined;
      if (hit && posts.has(hit.code)) return { post: posts.get(hit.code)!, index: hit.index };

      // 2) O bloco do post: link /p/<código>, ou o anunciante (anúncios não têm esse link).
      const scope = el.closest('article') ?? el.closest('a[href*="/p/"], a[href*="/reel/"]') ?? el.closest('main') ?? document.body;
      let code = codeFromHref(el.closest('a')?.getAttribute('href') ?? null);
      if (!code) for (const a of scope.querySelectorAll('a[href]')) if ((code = codeFromHref(a.getAttribute('href')))) break;
      if (!code && scope.tagName !== 'ARTICLE') code = codeFromHref(location.pathname);
      let post = code ? posts.get(code) : undefined;
      if (!post && scope.tagName === 'ARTICLE') {
        // Anúncio: compara as imagens do bloco e, por fim, o @ do anunciante.
        for (const i of scope.querySelectorAll('img')) {
          const k = byKey.get(fileKey(i.currentSrc || i.src));
          if (k) {
            post = posts.get(k.code);
            break;
          }
        }
        if (!post) {
          const users = new Set([...scope.querySelectorAll('a[href]')].map((a) => new URL((a as HTMLAnchorElement).href).pathname.split('/')[1]).filter(Boolean));
          post = [...posts.values()].reverse().find((p) => p.adId && users.has(p.username));
        }
      }
      if (!post) return undefined;
      let idx = activeDot(scope, post.items.length);
      if (idx == null && el instanceof HTMLVideoElement) idx = post.items.findIndex((m) => m.kind === 'video');
      return { post, index: Math.max(0, Math.min(idx ?? 0, post.items.length - 1)) };
    }

    document.addEventListener('aio-ig-context', (e) => {
      const req = (e as CustomEvent<IgContextRequest>).detail;
      req.reply(resolve(req.el));
    });
  },
});
