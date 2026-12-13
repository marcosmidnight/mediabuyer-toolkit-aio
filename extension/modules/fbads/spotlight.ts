/**
 * Destaque de anúncios no feed: o orgânico apaga (sem cor, meio transparente) e o
 * anúncio ganha a mesma moldura escura que a extensão põe na Biblioteca de Anúncios —
 * o post vira o corpo do cartão e a barra de informações fecha o topo.
 *
 * A barra vive num Shadow DOM próprio: o CSS do Facebook não alcança o nosso, nem o
 * nosso vaza para a página. Só a moldura mora no documento, porque precisa pintar
 * nós do Facebook.
 *
 * Os três links da tabela se resolvem sozinhos, numa fila: só o anúncio que está na
 * tela, um de cada vez, e nunca enquanto a pessoa tem um menu ou painel aberto.
 */
import { browser } from 'wxt/browser';
import { esc, icon, SHADOW_BASE } from '@/core/ui';
import { collectPosts } from '@/modules/fb/dom';
import { isFeedAd, readAd, type FeedAd } from './detect';
import { t } from './i18n';
import { linksFor, sweepScripts } from './catalog';

const STYLE_ID = 'aio-spotlight';
const HOST_TAG = 'aio-ad-bar';
const MARK = 'aioSpot';

/** Mesmos valores da moldura da Biblioteca (entrypoints/adlib.content.ts). */
const FRAME_BG = '#111113';
const FRAME_LINE = 'rgba(255,255,255,.06)';

const PAGE_CSS = `
/* O orgânico fica apagado e sem cor o tempo todo, hover inclusive: no modo anúncios
   o olho tem que bater no que é anúncio, e post que acende ao passar o mouse rouba
   essa atenção de volta. Só o anúncio escapa disso. */
[data-aio-spot="organic"] {
  opacity: .5 !important;
  filter: grayscale(1) !important;
  transition: opacity .25s ease, filter .25s ease;
}

${HOST_TAG} { display: block; margin: 0; }
/* O anúncio vira o corpo da moldura: a barra encosta em cima e os cantos fecham embaixo. */
[data-aio-spot="ad"] {
  box-sizing: border-box;
  padding: 0 5px 5px;
  border-radius: 0 0 14px 14px;
  background: ${FRAME_BG};
  box-shadow: 0 0 0 1px ${FRAME_LINE} inset, 0 8px 24px -12px rgba(0,0,0,.45);
}
[data-aio-spot="ad"] > * { border-radius: 10px; overflow: hidden; }
`;

const BAR_CSS = `${SHADOW_BASE}
:host { display: block; }
.bar { margin: 0; padding: 11px 12px 10px; border-radius: 14px 14px 0 0;
  background: ${FRAME_BG}; box-shadow: 0 0 0 1px ${FRAME_LINE} inset;
  color: var(--ink); font-size: var(--fs); line-height: 1.35;
  --ink-2: rgba(255,255,255,.8); --ink-3: rgba(255,255,255,.64); }

.top { display: flex; align-items: center; gap: 8px; min-width: 0; }
.who { flex: 1; min-width: 0; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
/* Tabela: o botão de copiar abre cada linha, na extrema esquerda. */
.facts { width: 100%; margin-top: 10px; border-collapse: collapse; table-layout: fixed; font-size: var(--fs-sm); }
.facts tr + tr > * { border-top: 1px solid rgba(255,255,255,.08); }
.facts td, .facts th { padding: 6px 0; vertical-align: middle; }
.cp { width: 30px; }
.facts th { width: 36%; padding-right: 10px; color: var(--ink-3); font-weight: 500; text-align: left; }
.v { overflow: hidden; }

.u, .off { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.u { color: var(--ink); text-decoration: none; border-bottom: 1px solid rgba(255,255,255,.3); }
.u:hover { border-bottom-color: var(--ink); }
.off { color: var(--ink-3); }
.off.wait::after { content: '…'; }

.mini { display: grid; place-items: center; width: 26px; height: 26px; border: 0; border-radius: var(--r-sm);
  background: transparent; color: var(--ink-3); cursor: pointer; }
.mini:hover { background: rgba(255,255,255,.12); color: var(--ink); }
.mini[disabled] { opacity: .35; cursor: default; }

.go { height: 24px; padding: 0 10px; border: 1px solid rgba(255,255,255,.18); border-radius: var(--r-sm);
  background: rgba(255,255,255,.07); color: var(--ink); font: inherit; font-size: var(--fs-sm); cursor: pointer; }
.go:hover { background: rgba(255,255,255,.14); }
.go[disabled] { opacity: .4; cursor: default; }
.foot { display: flex; justify-content: flex-end; padding: 6px 2px 0; }
.go.all { display: inline-flex; align-items: center; gap: 6px; }
.go.all svg { width: 14px; height: 14px; }
.mini svg { width: 14px; height: 14px; }

.msg { margin-top: 8px; color: var(--ok); font-size: var(--fs-sm); }
.msg:empty { display: none; }
`;

let on = false;
let observer: MutationObserver | null = null;
let tick: number | undefined;

function pageStyle(enable: boolean) {
  const old = document.getElementById(STYLE_ID);
  if (!enable) return old?.remove();
  if (old) return;
  const st = document.createElement('style');
  st.id = STYLE_ID;
  st.textContent = PAGE_CSS;
  (document.head ?? document.documentElement).appendChild(st);
}

/** Encurta a URL para caber na célula, sem perder o que identifica o destino. */
function pretty(url: string, max = 46): string {
  try {
    const u = new URL(url);
    const s = u.hostname.replace(/^www\./, '') + u.pathname.replace(/\/$/, '') + u.search;
    return s.length > max ? `${s.slice(0, max)}…` : s;
  } catch {
    return url.length > max ? `${url.slice(0, max)}…` : url;
  }
}

const ymd = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/**
 * Linha para colar na planilha, na MESMA ordem e com o mesmo "X" para campo vazio
 * que o copiador de anúncios do Instagram (modules/instagram/context.ts): data,
 * biblioteca, página, vazio, link do anúncio, destino. Assim as duas redes caem
 * nas mesmas colunas da mesma planilha.
 */
function sheetLine(got: Record<Field, string>): string {
  return [ymd(new Date()), got.library || 'X', got.page || 'X', '', got.creative || 'X', got.landing || 'X'].join('\t');
}

/** Campos vazios na linha. A coluna 3 fica vazia de propósito, então não conta. */
const missingIn = (line: string) => line.split('\t').filter((x, i) => i !== 3 && x === 'X').length;

const linkHtml = (url: string) => `<a class="u" href="${esc(url)}" target="_blank" rel="noopener" title="${esc(url)}">${esc(pretty(url))}</a>`;

/** Linha da tabela: copiar na ponta esquerda, rótulo, valor. */
function rowHtml(k: Field, labelText: string, valueHtml: string, canCopy: boolean): string {
  return `<tr data-row="${k}">
    <td class="cp"><button class="mini" data-k="${k}" ${canCopy ? '' : 'disabled'} title="${esc(t('copy'))}" aria-label="${esc(t('copy'))}">${icon('copy')}</button></td>
    <th>${esc(labelText)}</th><td class="v">${valueHtml}</td></tr>`;
}

/**
 * Só o que o media buyer abre de fato. Criativo e página de destino continuam
 * resolvíveis em library.ts e no background, mas fora da tabela por enquanto.
 */
type Field = 'library' | 'creative' | 'landing' | 'page';

interface BarApi {
  post: HTMLElement;
  ad: FeedAd;
  /** Quando a barra nasceu, para saber a hora de desistir do id. */
  born: number;
  got: Record<Field, string>;
  set(k: Field, url: string): void;
  fail(k: Field, html: string): void;
  alive(): boolean;
}

function buildBar(host: HTMLElement, ad: FeedAd, post: HTMLElement): BarApi {
  const root = host.shadowRoot ?? host.attachShadow({ mode: 'open' });
  /**
   * O destino JÁ é o l.php: vale como link da página de destino, porque é o
   * endereço que o anúncio de fato abre, e é o único que existe no DOM — o `u`
   * vem cifrado e o endereço final só aparece depois do redirecionamento.
   */
  const got: Record<Field, string> = { library: '', creative: '', landing: ad.redirectUrl, page: ad.pageUrl };
  const waiting = `<span class="off wait">${esc(t('resolving'))}</span>`;

  root.innerHTML = `<style>${BAR_CSS}</style>
    <div class="bar">
      <div class="top">
        <span class="tag info"><i class="dot"></i>${esc(t('ad'))}</span>
        <b class="who">${esc(ad.advertiser || '—')}</b>
      </div>
      <table class="facts">
        ${rowHtml('library', t('rowLibrary'), waiting, false)}
        ${rowHtml('creative', t('rowCreative'), waiting, false)}
        ${rowHtml(
          'landing',
          t('rowLanding'),
          ad.redirectUrl ? linkHtml(ad.redirectUrl) : `<span class="off">${esc(t('none'))}</span>`,
          !!ad.redirectUrl,
        )}
        ${rowHtml('page', t('rowPage'), ad.pageUrl ? linkHtml(ad.pageUrl) : `<span class="off">${esc(t('none'))}</span>`, !!ad.pageUrl)}
      </table>
      <div class="foot"><button class="go all" data-all="1">${icon('copy')}<span>${esc(t('copyAll'))}</span></button></div>
      <div class="msg" role="status"></div>
    </div>`;

  const msg = root.querySelector('.msg') as HTMLElement;
  const say = (text: string) => {
    msg.textContent = text;
    if (text) setTimeout(() => (msg.textContent = ''), 3500);
  };
  const put = async (text: string) => {
    if (!text) return say(t('nothingToCopy'));
    await navigator.clipboard.writeText(text).catch(() => {});
    say(t('copied'));
  };
  const cellOf = (k: Field) => root.querySelector(`[data-row="${k}"] .v`) as HTMLElement | null;

  const api: BarApi = {
    post,
    ad,
    born: Date.now(),
    got,
    alive: () => root.isConnected && host.isConnected,
    set(k, url) {
      got[k] = url;
      const cell = cellOf(k);
      if (cell) cell.innerHTML = linkHtml(url);
      const cp = root.querySelector(`button[data-k="${k}"]`) as HTMLButtonElement | null;
      if (cp) cp.disabled = false;
    },
    fail(k, html) {
      const cell = cellOf(k);
      if (cell) cell.innerHTML = html;
    },
  };

  root.addEventListener('click', async (e) => {
    const target = e.target as Element;

    const all = target.closest<HTMLButtonElement>('button[data-all]');
    if (all) {
      e.preventDefault();
      e.stopPropagation();
      const line = sheetLine(got);
      await navigator.clipboard.writeText(line).catch(() => {});
      const n = missingIn(line);
      say(n ? t('copiedPartial') : t('copied'));
      return;
    }

    const b = target.closest<HTMLButtonElement>('button[data-k]');
    if (!b) return;
    e.preventDefault();
    e.stopPropagation();

    const k = b.dataset.k;
    if (k === 'library' || k === 'creative' || k === 'landing' || k === 'page') void put(got[k]);
  });
  // O feed não pode receber os cliques da nossa barra.
  for (const ev of ['mousedown', 'mouseup', 'pointerdown', 'pointerup', 'click']) host.addEventListener(ev, (x) => x.stopPropagation());

  return api;
}

/* ---------- link da Biblioteca ---------- */

/**
 * Sem abrir nada: o id vem do próprio payload do feed (modules/fbads/catalog.ts).
 * Por isso não há mais fila, espera entre anúncios, nem cuidado para não disputar a
 * tela com quem está navegando — nada aqui mexe na página.
 *
 * Ainda assim tenta mais de uma vez: quando o anúncio acaba de entrar no feed, a
 * barra pode nascer antes da resposta que traz o id dele.
 */
const GIVE_UP = 20000;

const pending = new Set<BarApi>();
let filling: number | undefined;

function fill() {
  sweepScripts();
  const now = Date.now();

  for (const api of [...pending]) {
    if (!api.alive()) {
      pending.delete(api);
      continue;
    }
    const { library, creative } = linksFor(api.post, api.ad.pageUrl);
    if (library) {
      api.set('library', library);
      if (creative) api.set('creative', creative);
      else api.fail('creative', `<span class="off">${esc(t('none'))}</span>`);
      pending.delete(api);
      continue;
    }
    if (now - api.born > GIVE_UP) {
      api.fail(
        'library',
        `<a class="u" href="${esc(api.ad.libraryUrl)}" target="_blank" rel="noopener">${esc(t('searchAdvertiser'))}</a>`,
      );
      api.fail('creative', `<span class="off">${esc(t('none'))}</span>`);
      pending.delete(api);
    }
  }

  if (!pending.size && filling !== undefined) {
    clearInterval(filling);
    filling = undefined;
  }
}

function watch(api: BarApi) {
  pending.add(api);
  fill();
  if (pending.size && filling === undefined) filling = window.setInterval(fill, 700);
}

/* ---------- varredura ---------- */

function scan() {
  if (!on) return;
  const posts = collectPosts();

  /**
   * Tira a marca de quem não é mais post. Sem isto, um nó marcado por engano fica
   * apagado para sempre — e se esse nó envolver o feed, filter e opacity descem para
   * tudo que está dentro, anúncio incluído.
   */
  const live = new Set(posts.map((p) => p.el));
  for (const el of document.querySelectorAll<HTMLElement>('[data-aio-spot]')) {
    if (!live.has(el)) delete el.dataset[MARK];
  }

  for (const p of posts) {
    if (!isFeedAd(p.el)) {
      if (p.el.dataset[MARK] !== 'organic') p.el.dataset[MARK] = 'organic';
      continue;
    }
    p.el.dataset[MARK] = 'ad';
    const prev = p.el.previousElementSibling;
    if (prev?.tagName.toLowerCase() === HOST_TAG) continue;
    const ad = readAd(p.el);
    // Anúncio ainda carregando: espera o próximo passe em vez de mostrar vazio.
    if (!ad.advertiser && !ad.domain) continue;
    const host = document.createElement(HOST_TAG);
    const api = buildBar(host, ad, p.el);
    p.el.parentElement?.insertBefore(host, p.el);
    watch(api);
  }

  /**
   * Barra órfã: a marca do post some no passe acima, mas a barra ficaria na página
   * para sempre. Aqui todo anúncio vivo já está marcado, então quem não tem um ao
   * lado está sobrando — caso do post que abriu em modal e depois fechou.
   */
  for (const host of document.querySelectorAll<HTMLElement>(HOST_TAG)) {
    const post = host.nextElementSibling;
    if (!(post instanceof HTMLElement) || post.dataset[MARK] !== 'ad') host.remove();
  }
}

const schedule = () => {
  clearTimeout(tick);
  tick = window.setTimeout(scan, 350);
};

export function setSpotlight(enable: boolean): void {
  if (on === enable) return;
  on = enable;
  pageStyle(enable);

  if (!enable) {
    observer?.disconnect();
    observer = null;
    clearTimeout(tick);
    pending.clear();
    clearInterval(filling);
    filling = undefined;
    document.querySelectorAll<HTMLElement>(`[data-aio-spot]`).forEach((el) => delete el.dataset[MARK]);
    document.querySelectorAll(HOST_TAG).forEach((el) => el.remove());
    return;
  }

  scan();
  observer = new MutationObserver(schedule);
  observer.observe(document.body, { childList: true, subtree: true });
  addEventListener('scroll', schedule, { passive: true });
}

export const spotlightOn = (): boolean => on;

/** Liga/desliga conforme a configuração, agora e a cada mudança. */
export function watchSpotlight(initial: boolean): void {
  setSpotlight(initial);
  browser.storage.onChanged.addListener((ch, area) => {
    if (area !== 'sync' || !ch.settings) return;
    const s = ch.settings.newValue as { adSpotlight?: boolean } | undefined;
    setSpotlight(!!s?.adSpotlight);
  });
}
