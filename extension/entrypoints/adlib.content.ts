import { browser } from 'wxt/browser';
import { send, type ImageFormat } from '@/core/messages';
import { initLang } from '@/core/settings';
import { ensureFont } from '@/core/ui';
import { COVER_SUFFIXES, t as tr } from '@/modules/adlib/i18n';
import { createAdBar, createDock, type AdDownloadKind, type DockState } from '@/modules/adlib/overlay';
import { adsFromDocument, findHasNextPage, findRawAds, findTotalCount, normalizeAd, parseResponseText, totalFromText } from '@/modules/adlib/parse';
import { adPathBase } from '@/modules/adlib/paths';
import type { AdlibContext, AdRecord } from '@/modules/adlib/types';

/** Pedido do botão flutuante (images.content) quando a mídia está dentro de um anúncio. */
export interface AdMediaRequest {
  adId: string;
  kind: 'video' | 'image';
  url: string;
  format: ImageFormat;
  done(result: { ok: boolean; message: string }): void;
}

const ID_RE = /\d{12,20}/g;

/**
 * Moldura da AIO em volta de cada anúncio: a barra vira o cabeçalho e o cartão do Facebook fica
 * encaixado logo abaixo, ocupando a altura toda da célula (cartões da mesma linha terminam juntos).
 * Seletores repetidos para ganhar das classes atômicas do Facebook sem !important.
 */
const FRAME_CSS = `
[data-aio-mode="frame"][data-aio-ad-id] { display: flex; flex-direction: column; box-sizing: border-box; min-width: 0; padding: 0 5px 5px;
  border-radius: 14px; background: #111113; box-shadow: 0 0 0 1px rgba(255,255,255,.06) inset, 0 8px 24px -12px rgba(0,0,0,.45); }
[data-aio-mode="frame"][data-aio-ad-id] > aio-ad-bar { flex: none; }
[data-aio-mode="frame"][data-aio-ad-id] > aio-ad-bar ~ * { flex: 1 1 auto; min-width: 0; margin-top: 0; margin-bottom: 0; box-sizing: border-box; border-radius: 10px; overflow: hidden; }
`;

export default defineContentScript({
  matches: ['*://*.facebook.com/ads/library*'],
  runAt: 'document_idle',
  async main() {
    // Idioma antes de montar a doca e as molduras. Respostas que chegarem enquanto isso ficam guardadas.
    const early: MessageEvent[] = [];
    const buffer = (e: MessageEvent) => void early.push(e);
    window.addEventListener('message', buffer);
    await initLang();
    const ads = new Map<string, AdRecord>();
    let hasMore = true;
    let scrolling = false;
    /** Total que a Biblioteca mostra ("~N resultados"); conta cada variação. */
    let total: number | undefined;
    /** Buscas da página em andamento e quando chegou a última resposta. */
    let pending = 0;
    let lastResponse = 0;
    let scrollStatus = '';
    /** A rolagem está esperando mais anúncios chegarem (fase "Esperando" na doca). */
    let waiting = false;
    /** Anúncios capturados: é o que o "~N resultados" conta (cada cartão, com suas variações agrupadas). */
    const covered = () => ads.size;
    /** Total de anúncios contando as variações de cada cartão. */
    const withVariations = () => {
      let n = 0;
      for (const a of ads.values()) n += Math.max(1, a.variations);
      return n;
    };
    const readTotal = () => (total ??= totalFromText(document.body?.innerText ?? ''));
    let searchKey = currentSearchKey();

    function currentSearchKey() {
      const p = new URLSearchParams(location.search);
      return ['q', 'view_all_page_id', 'country', 'active_status', 'media_type', 'ad_type', 'id'].map((k) => p.get(k) ?? '').join('|');
    }

    function context(): AdlibContext {
      const p = new URLSearchParams(location.search);
      const q = p.get('q')?.trim();
      const pageId = p.get('view_all_page_id');
      let label = tr('labelLibrary');
      if (q) label = q;
      else if (pageId) label = [...ads.values()].find((a) => a.pageId === pageId)?.pageName ?? tr('labelPage', { id: pageId });
      else if (p.get('id')) label = tr('labelAd', { id: p.get('id')! });
      return { label, country: p.get('country') ?? '', url: location.href };
    }

    // ---------- doca flutuante ----------
    const dock = createDock({
      toggleScroll: (max) => (scrolling ? (scrolling = false) : void autoScroll(max)),
      downloadAll: async (o) => {
        // Antes de baixar, carrega o resto da lista (se ainda falta e a página tem mais).
        const t = readTotal();
        if (!scrolling && hasMore && (!t || covered() < t * 0.97)) {
          await autoScroll(Infinity, tr('capturingBeforeDownload'));
        }
        if (!ads.size) throw new Error(tr('noAdsCaptured'));
        await send({
          type: 'adlib-download',
          ads: [...ads.values()],
          context: context(),
          options: { videos: o.videos, images: o.images, covers: false, csv: o.csv, csvSeparator: ';' },
        });
      },
      cancel: () => void send({ type: 'adlib-cancel' }),
    });
    ensureFont((p) => browser.runtime.getURL(p as '/'));
    document.documentElement.appendChild(dock.host);

    function notify() {
      dock.update({ count: ads.size, covered: covered(), variations: withVariations(), total: readTotal(), scrolling, hasMore, scrollStatus, waiting });
      scheduleDecorate();
    }

    function ingest(root: unknown) {
      let added = 0;
      for (const raw of findRawAds(root)) {
        const ad = normalizeAd(raw);
        if (ad.id && !ads.has(ad.id)) {
          ads.set(ad.id, ad);
          added++;
        }
      }
      const hn = findHasNextPage(root);
      if (hn !== undefined) hasMore = hn;
      const tc = findTotalCount(root);
      if (tc !== undefined && tc > 0) total = tc;
      if (added || hn === false) notify();
    }

    // 1) Primeira página: vem embutida no HTML.
    const first = adsFromDocument(document);
    first.ads.forEach((raw) => {
      const ad = normalizeAd(raw);
      if (ad.id) ads.set(ad.id, ad);
    });
    if (first.hasNext !== undefined) hasMore = first.hasNext;
    if (first.total) total = first.total;

    // 2) Páginas seguintes: respostas repassadas pelo adlib-hook (mundo MAIN).
    const onPageMessage = (e: MessageEvent) => {
      if (e.source !== window) return;
      if (e.data?.__aio === 'adlib-request') {
        pending = Math.max(0, pending + (e.data.phase === 'start' ? 1 : -1));
        if (e.data.phase === 'end') lastResponse = Date.now();
        return;
      }
      if (e.data?.__aio !== 'adlib-response' || typeof e.data.text !== 'string') return;
      lastResponse = Date.now();
      for (const j of parseResponseText(e.data.text)) ingest(j);
    };
    window.addEventListener('message', onPageMessage);
    window.removeEventListener('message', buffer);
    early.forEach(onPageMessage);

    // 3) Nova busca sem recarregar a página: começa uma lista nova.
    setInterval(() => {
      const k = currentSearchKey();
      if (k !== searchKey) {
        searchKey = k;
        ads.clear();
        hasMore = true;
        total = undefined;
        scrollStatus = '';
        notify();
      }
    }, 1000);

    // ---------- barra em cada anúncio ----------
    const frameStyle = Object.assign(document.createElement('style'), { textContent: FRAME_CSS });
    frameStyle.dataset.aio = 'adlib-frame';
    document.head.appendChild(frameStyle);

    const idsIn = (el: Element) => new Set((el.textContent?.match(ID_RE) ?? []).filter((x) => ads.has(x)));
    /** Cartão branco do Facebook: tem borda e fundo próprios e tamanho de cartão. */
    function isCard(el: Element) {
      const c = getComputedStyle(el);
      if (c.borderTopWidth === '0px' || c.backgroundColor === 'rgba(0, 0, 0, 0)') return false;
      const r = el.getBoundingClientRect();
      return r.width >= 200 && r.height >= 150;
    }
    /**
     * Onde entra a barra. A partir do texto do ID, acha o cartão do anúncio. Se o pai dele for só a
     * célula deste anúncio (mesma largura, sem outro anúncio), a célula vira a moldura. Senão
     * (página com um anúncio só, layouts diferentes), a barra entra no topo do próprio cartão.
     */
    function placeFor(start: Element): { el: HTMLElement; mode: 'frame' | 'inline' } | undefined {
      let card: Element | null = start;
      while (card && card !== document.body && !isCard(card)) card = card.parentElement;
      if (!card || card === document.body || idsIn(card).size > 1) return undefined;
      const cell = card.parentElement;
      if (cell && cell !== document.body && idsIn(cell).size <= 1) {
        const a = card.getBoundingClientRect();
        const b = cell.getBoundingClientRect();
        const others = [...cell.children].filter((k) => k !== card && k.tagName !== 'AIO-AD-BAR' && k.getBoundingClientRect().height > 2);
        if (Math.abs(b.width - a.width) <= 12 && !others.length) return { el: cell as HTMLElement, mode: 'frame' };
      }
      return { el: card as HTMLElement, mode: 'inline' };
    }

    function decorate() {
      if (!ads.size) return;
      const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      const found: { node: Text; id: string }[] = [];
      let n: Node | null;
      while ((n = tw.nextNode())) {
        const t = (n as Text).data;
        if (t.length > 80) continue; // o rótulo do ID é curto ("Library ID: 123…")
        const m = t.match(ID_RE);
        if (m && ads.has(m[0])) found.push({ node: n as Text, id: m[0] });
      }
      for (const { node, id } of found) {
        const parent = node.parentElement;
        // Janela "Ver detalhes do anúncio" e cópias escondidas ficam de fora.
        if (!parent || parent.closest('aio-ad-bar, [role=dialog], [aria-hidden=true]') || !parent.getClientRects().length) continue;
        const place = placeFor(parent);
        if (!place) continue;
        const root = place.el;
        if (root.dataset.aioAdId === id && root.querySelector(':scope > aio-ad-bar')) continue;
        // Outro anúncio já ocupou este bloco (o site reaproveitou a célula): tira a moldura antiga.
        root.querySelectorAll('[data-aio-ad-id]').forEach((x) => {
          delete (x as HTMLElement).dataset.aioAdId;
          delete (x as HTMLElement).dataset.aioMode;
          x.querySelectorAll(':scope > aio-ad-bar').forEach((b) => b.remove());
        });
        root.querySelectorAll(':scope > aio-ad-bar').forEach((b) => b.remove());
        root.dataset.aioAdId = id;
        root.dataset.aioMode = place.mode;
        const bar = createAdBar(ads.get(id)!, barActions(id));
        if (place.mode === 'inline') bar.setAttribute('inline', '');
        root.prepend(bar);
      }
    }

    let decoTimer: number | undefined;
    function scheduleDecorate() {
      clearTimeout(decoTimer);
      decoTimer = window.setTimeout(decorate, 300);
    }
    // O site redesenha os cartões ao rolar/filtrar: reaplica as barras.
    new MutationObserver((muts) => {
      if (muts.some((m) => [...m.addedNodes].some((x) => !(x instanceof HTMLElement && x.tagName.startsWith('AIO-'))))) scheduleDecorate();
    }).observe(document.body, { childList: true, subtree: true });

    function barActions(id: string) {
      return {
        download: async (kind: AdDownloadKind) => {
          const ad = ads.get(id)!;
          const hasVideo = ad.media.some((m) => m.kind === 'video');
          // Rápido: vídeo(s) se houver; senão, a(s) imagem(ns). Sempre na maior qualidade.
          const videos = kind === 'video' || (kind === 'best' && hasVideo);
          const images = kind === 'image' || (kind === 'best' && !hasVideo);
          const r = await send<{ ok: boolean; files: string[] }>({ type: 'adlib-download-one', ad, videos, images, covers: kind === 'cover' });
          const files = kind === 'cover' ? r.files.filter((f) => COVER_SUFFIXES.some((x) => f.includes(x))) : r.files;
          return files.length === 1
            ? tr('savedTo', { path: files[0] })
            : tr('filesSaved', { n: files.length, dir: files[0]?.replace(/\/[^/]*$/, '') ?? '' });
        },
        copy: async (what: 'text' | 'id') => {
          const ad = ads.get(id)!;
          await navigator.clipboard.writeText(what === 'id' ? ad.id : [ad.title, ad.body, ad.linkUrl].filter(Boolean).join('\n\n'));
        },
      };
    }

    // ---------- botão flutuante sobre mídia de um anúncio ----------
    document.addEventListener('aio-ad-media', (e) => {
      const req = (e as CustomEvent<AdMediaRequest>).detail;
      const ad = ads.get(req.adId);
      if (!ad) return req.done({ ok: false, message: tr('adNotFound') });
      void (async () => {
        try {
          if (req.kind === 'video') {
            const r = await send<{ ok: boolean; files: string[] }>({ type: 'adlib-download-one', ad, videos: true, images: false, covers: false });
            return req.done({ ok: true, message: tr('savedTo', { path: r.files.join(', ') }) });
          }
          // Imagem: troca a miniatura exibida pela original do anúncio, se for a mesma foto.
          const file = (u: string) => {
            try {
              return new URL(u).pathname.split('/').pop() ?? u;
            } catch {
              return u;
            }
          };
          const imgs = ad.media.filter((m) => m.kind === 'image');
          const idx = imgs.findIndex((m) => file(m.url) === file(req.url));
          const url = idx >= 0 ? imgs[idx].url : req.url;
          const suffix = imgs.length > 1 && idx >= 0 ? `_${idx + 1}` : '';
          const r = await send<{ ok: boolean; filename: string }>({
            type: 'download-image',
            url,
            format: req.format,
            pageUrl: location.href,
            pathBase: adPathBase(ad) + suffix,
          });
          req.done({ ok: true, message: tr('savedTo', { path: r.filename }) });
        } catch (err) {
          req.done({ ok: false, message: (err as Error).message });
        }
      })();
    });

    // ---------- rolagem automática ----------
    const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
    /** Espera até chegar anúncio novo (ou o tempo acabar). */
    async function waitForGrowth(ms: number) {
      const start = ads.size;
      const until = Date.now() + ms;
      while (scrolling && ads.size === start && Date.now() < until) await sleep(150);
    }
    /** Cutuca a lista para a Biblioteca carregar a próxima página. */
    function nudge(round: number) {
      const el = document.scrollingElement ?? document.documentElement;
      if (round % 3 === 2) el.scrollTop = Math.max(0, el.scrollHeight - innerHeight * 2.5); // sobe um pouco e desce de novo
      requestAnimationFrame(() => (el.scrollTop = el.scrollHeight));
      // Alguns layouts mostram um botão "Ver mais" no fim da lista.
      const more = [...document.querySelectorAll<HTMLElement>('div[role=button], a[role=button], button')].find((b) =>
        /^(ver mais|see more|carregar mais|load more|mostrar mais|show more|mehr anzeigen|mehr laden|weitere anzeigen)$/i.test(b.innerText?.trim() ?? ''),
      );
      if (more && more.getBoundingClientRect().height) more.click();
    }
    /**
     * Rola até a lista acabar. Mira o total que a Biblioteca mostra; quando os anúncios param de chegar,
     * espera mais quanto mais longe do total estiver (a listagem às vezes demora ou trava um pouco).
     */
    async function autoScroll(max: number, label = tr('scrolling')) {
      if (scrolling) return;
      scrolling = true;
      let lastGrowth = Date.now();
      let size = ads.size;
      let round = 0;
      let reason = '';
      const t0 = readTotal();
      const say = (text: string, isWaiting = false) => {
        scrollStatus = text;
        waiting = isWaiting;
        notify();
      };
      say(`${label}…`);
      while (scrolling) {
        const t = readTotal();
        const have = covered();
        if (have >= max) {
          reason = tr('stoppedAtLimit', { max });
          break;
        }
        // A Biblioteca avisou que não há mais páginas: termina assim que a última resposta assentar.
        if (!hasMore && pending === 0 && Date.now() - lastResponse > 1500) {
          reason = tr('endOfList');
          break;
        }
        nudge(round++);
        await waitForGrowth(2200);
        if (ads.size > size) {
          size = ads.size;
          lastGrowth = Date.now();
        }
        // Busca em andamento conta como progresso (até 20 s), para não desistir no meio de uma resposta lenta.
        if (pending > 0 && Date.now() - lastGrowth < 20000) lastGrowth = Math.max(lastGrowth, Date.now() - 1000);
        const ratio = t ? have / t : 0;
        const patience = !t ? 20000 : ratio >= 0.97 ? 7000 : ratio >= 0.9 ? 14000 : ratio >= 0.7 ? 25000 : 40000;
        const idle = Date.now() - lastGrowth;
        if (idle > patience) {
          reason = tr('listStalled');
          break;
        }
        const left = Math.ceil((patience - idle) / 1000);
        say(idle > 3500 ? tr('waitingMore', { s: left }) : `${label}…`, idle > 3500);
      }
      const stopped = !reason;
      scrolling = false;
      waiting = false;
      const t = readTotal() ?? t0;
      const have = covered();
      scrollStatus = stopped
        ? tr('stoppedSummary', { have, total: t ?? 0 })
        : tr('reasonSummary', { reason, have, total: t ?? 0, pct: t ? Math.min(100, Math.round((have / t) * 100)) : 0 });
      notify();
    }

    // Progresso do "baixar todos", enviado pelo background para esta aba.
    browser.runtime.onMessage.addListener((msg: { type?: string; job?: DockState['job'] }) => {
      if (msg?.type === 'adlib-progress') dock.update({ job: msg.job });
    });

    notify();
  },
});
