/**
 * Motor do aquecimento. Roda dentro da página do Facebook.
 *
 * Uma navegação derruba o content script, então o roteiro NÃO é um laço: é uma
 * máquina de estado no storage. A cada carregamento o motor lê em que passo está,
 * cumpre o passo e navega para o próximo.
 *
 * O que torna o comportamento crível:
 *  - o mouse percorre uma curva com tremor até um ponto aleatório dentro do botão,
 *    hesita e pressiona por alguns quadros — nada de clique teleportado no centro;
 *  - cada post é enquadrado no meio da tela antes de ser lido;
 *  - o tempo de leitura acompanha o tamanho do texto, com releituras de vez em quando;
 *  - no feed geral só interage com o que é do nicho e passa batido no resto.
 */
import { browser } from 'wxt/browser';
import { collectPosts, matchesTerms, reacted, SEL_FOLLOW, SEL_LIKE, txt } from '@/modules/fb/dom';
import { buildPlan, customNiche, EMPTY_STATS, NICHES, planTerms, WARM_KEY, WARM_STATS, type WarmState, type WarmStats } from './plan';

const rnd = (a: number, b: number) => Math.floor(Math.random() * (b - a + 1)) + a;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

let aborted = false;

/* ---------- estado ---------- */
export async function getWarm(): Promise<WarmState | null> {
  return ((await browser.storage.local.get(WARM_KEY))[WARM_KEY] as WarmState | undefined) ?? null;
}
export async function getWarmStats(): Promise<WarmStats> {
  return ((await browser.storage.local.get(WARM_STATS))[WARM_STATS] as WarmStats | undefined) ?? { ...EMPTY_STATS };
}
const setWarm = (s: WarmState | null) => browser.storage.local.set({ [WARM_KEY]: s });

async function bump(k: keyof WarmStats) {
  const s = await getWarmStats();
  s[k] += 1;
  await browser.storage.local.set({ [WARM_STATS]: s });
}

/** Avisa a barra do que está acontecendo agora. */
function say(note: string, step = -1, total = -1) {
  document.dispatchEvent(new CustomEvent('aio-warm-note', { detail: { note, step, total } }));
}

export async function startWarm(niche: string, custom: boolean): Promise<void> {
  const n = custom ? customNiche(niche) : NICHES[niche];
  if (!n) return;
  const plan = buildPlan(n);
  await browser.storage.local.set({ [WARM_STATS]: { ...EMPTY_STATS } });
  await setWarm({ running: true, niche, custom, step: 0, plan, terms: planTerms(n), startedAt: Date.now() });
  location.assign(plan[0].url);
}

export async function stopWarm(): Promise<void> {
  aborted = true;
  await setWarm(null);
}

/* ---------- tempo que respeita o "parar" ---------- */
async function sleep(min: number, max?: number) {
  const ms = max ? rnd(min, max) : min;
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    if (aborted) throw new Error('ABORT');
    await wait(Math.min(100, ms));
  }
  if (aborted) throw new Error('ABORT');
}

/* ---------- mouse ---------- */
let cursor = { x: innerWidth / 2, y: innerHeight / 2 };
let hovered: Element | null = null;

type EvtInit = MouseEventInit & PointerEventInit;
const mk = <T extends MouseEvent>(C: new (t: string, i: EvtInit) => T, type: string, x: number, y: number, extra: EvtInit = {}) =>
  new C(type, { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, screenX: x, screenY: y + 80, view: window, ...extra });

const PTR: EvtInit = { pointerId: 1, pointerType: 'mouse', isPrimary: true };

function moveCursor(x: number, y: number) {
  const el = document.elementFromPoint(Math.max(0, Math.min(x, innerWidth - 1)), Math.max(0, Math.min(y, innerHeight - 1)));
  if (!el) return;
  if (el !== hovered) {
    if (hovered) {
      hovered.dispatchEvent(mk(MouseEvent, 'mouseout', x, y, { relatedTarget: el }));
      hovered.dispatchEvent(mk(PointerEvent, 'pointerout', x, y, PTR));
    }
    el.dispatchEvent(mk(PointerEvent, 'pointerover', x, y, PTR));
    el.dispatchEvent(mk(MouseEvent, 'mouseover', x, y, { relatedTarget: hovered }));
    el.dispatchEvent(mk(MouseEvent, 'mouseenter', x, y, { bubbles: false }));
    hovered = el;
  }
  el.dispatchEvent(mk(PointerEvent, 'pointermove', x, y, PTR));
  el.dispatchEvent(mk(MouseEvent, 'mousemove', x, y));
}

/** Curva de Bézier com tremor: o ponteiro chega andando, não aparece no destino. */
async function moveTo(tx: number, ty: number) {
  const { x: sx, y: sy } = cursor;
  const dist = Math.hypot(tx - sx, ty - sy);
  const steps = Math.max(8, Math.min(28, Math.round(dist / 22) + rnd(4, 9)));
  const cx = (sx + tx) / 2 + rnd(-70, 70);
  const cy = (sy + ty) / 2 + rnd(-50, 50);

  for (let i = 1; i <= steps; i++) {
    if (aborted) throw new Error('ABORT');
    const t = i / steps;
    const e = t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t;
    const jx = i < steps ? rnd(-2, 2) : 0;
    const jy = i < steps ? rnd(-2, 2) : 0;
    const x = (1 - e) ** 2 * sx + 2 * (1 - e) * e * cx + e * e * tx + jx;
    const y = (1 - e) ** 2 * sy + 2 * (1 - e) * e * cy + e * e * ty + jy;
    moveCursor(x, y);
    cursor = { x, y };
    await wait(rnd(7, 21));
  }
}

async function click(el: HTMLElement): Promise<boolean> {
  await ensureVisible(el);
  const r = el.getBoundingClientRect();
  if (r.width < 4 || r.height < 4) return false;
  // ponto qualquer no miolo do botão — o centro exato denuncia automação
  const x = r.left + r.width * (0.28 + Math.random() * 0.44);
  const y = r.top + r.height * (0.28 + Math.random() * 0.44);

  await moveTo(x, y);
  await sleep(rnd(130, 430));
  el.dispatchEvent(mk(PointerEvent, 'pointerdown', x, y, { ...PTR, button: 0, buttons: 1 }));
  el.dispatchEvent(mk(MouseEvent, 'mousedown', x, y, { button: 0, buttons: 1, detail: 1 }));
  await sleep(rnd(55, 145));
  el.dispatchEvent(mk(PointerEvent, 'pointerup', x, y, { ...PTR, button: 0, buttons: 0 }));
  el.dispatchEvent(mk(MouseEvent, 'mouseup', x, y, { button: 0, buttons: 0, detail: 1 }));
  el.dispatchEvent(mk(MouseEvent, 'click', x, y, { button: 0, buttons: 0, detail: 1 }));
  return true;
}

/* ---------- rolagem ---------- */
type Scroller = Window | HTMLElement;

/** Reels e Watch rolam num container interno; o feed rola na janela. */
function scrollerFor(el: HTMLElement): Scroller {
  let n = el.parentElement;
  while (n && n !== document.body) {
    const ov = getComputedStyle(n).overflowY;
    if (/(auto|scroll)/.test(ov) && n.scrollHeight > n.clientHeight + 40) return n;
    n = n.parentElement;
  }
  return window;
}
const sTop = (s: Scroller) => (s === window ? scrollY : (s as HTMLElement).scrollTop);
const sView = (s: Scroller) => (s === window ? innerHeight : (s as HTMLElement).clientHeight);
const sMax = (s: Scroller) =>
  s === window ? Math.max(0, document.documentElement.scrollHeight - innerHeight) : Math.max(0, (s as HTMLElement).scrollHeight - (s as HTMLElement).clientHeight);
const sBy = (s: Scroller, d: number) => (s === window ? scrollBy(0, d) : ((s as HTMLElement).scrollTop += d));

/** Devolve false quando a rolagem trava, em vez de insistir à toa. */
async function scrollTo(target: number, sc: Scroller = window): Promise<boolean> {
  const goal = Math.max(0, Math.min(Math.round(target), sMax(sc)));
  let guard = 0;
  let stall = 0;
  while (Math.abs(sTop(sc) - goal) > 10 && guard++ < 300) {
    if (aborted) throw new Error('ABORT');
    const before = sTop(sc);
    const diff = goal - before;
    sBy(sc, Math.sign(diff) * Math.min(Math.abs(diff), rnd(80, 210)));
    moveCursor(cursor.x + rnd(-3, 3), cursor.y + rnd(-3, 3));
    await wait(rnd(26, 72));
    if (Math.abs(sTop(sc) - before) < 2) {
      if (++stall >= 4) return false;
    } else stall = 0;
    if (Math.random() < 0.05) await sleep(rnd(220, 650));
  }
  await sleep(rnd(160, 420));
  return true;
}

/** Centraliza o post; post mais alto que a tela encosta o topo abaixo do cabeçalho. */
async function frame(el: HTMLElement) {
  const sc = scrollerFor(el);
  const vh = sView(sc);
  const r = el.getBoundingClientRect();
  const target =
    sc === window
      ? r.height > vh - 170
        ? scrollY + r.top - rnd(80, 110)
        : scrollY + r.top - (vh - r.height) / 2 + rnd(-18, 18)
      : r.top - (sc as HTMLElement).getBoundingClientRect().top + (sc as HTMLElement).scrollTop - (r.height > vh - 170 ? rnd(40, 80) : (vh - r.height) / 2);

  const ok = await scrollTo(target, sc);
  const nr = el.getBoundingClientRect();
  if (!ok || nr.top > vh * 0.7 || nr.bottom < vh * 0.3) {
    el.scrollIntoView({ block: 'center' });
    await sleep(500, 900);
  }
}

async function ensureVisible(el: HTMLElement) {
  const r = el.getBoundingClientRect();
  if (r.top > 110 && r.bottom < innerHeight - 70) return;
  const sc = scrollerFor(el);
  const target =
    sc === window
      ? scrollY + r.top - innerHeight / 2 + r.height / 2
      : r.top - (sc as HTMLElement).getBoundingClientRect().top + (sc as HTMLElement).scrollTop - sView(sc) / 2;
  const ok = await scrollTo(target, sc);
  const nr = el.getBoundingClientRect();
  if (!ok || nr.top < 90 || nr.bottom > innerHeight - 50) {
    el.scrollIntoView({ block: 'center' });
    await sleep(400, 800);
  }
}

/* ---------- leitura ---------- */
function readTime(post: HTMLElement): number {
  const words = txt(post).split(/\s+/).length;
  const media = post.querySelector('img,video') ? rnd(1300, 3400) : 0;
  return Math.min(Math.max(1000 + words * rnd(26, 52) + media, 2400), 11000);
}

async function expand(post: HTMLElement) {
  const more = Array.from(post.querySelectorAll<HTMLElement>('[role="button"]')).find((b) => /^(ver mais|see more)$/i.test(txt(b)));
  if (more) {
    await click(more);
    await sleep(600, 1400);
  }
}

/* ---------- rotinas ---------- */
const DONE = new WeakSet<HTMLElement>();

async function doPosts(terms: string[], onlyMatching: boolean, maxReactions: number, maxPosts: number) {
  let reactions = 0;
  let seen = 0;
  let dry = 0;

  while (seen < maxPosts && reactions < maxReactions && dry < 5) {
    const list = collectPosts().filter((p) => p.like && !DONE.has(p.el) && !reacted(p.el));
    if (!list.length) {
      say('procurando posts');
      await scrollTo(scrollY + rnd(600, 1000));
      await sleep(1400, 2800);
      dry++;
      continue;
    }
    dry = 0;

    for (const p of list) {
      if (aborted || seen >= maxPosts || reactions >= maxReactions) break;
      DONE.add(p.el);
      seen++;
      await frame(p.el);

      const hit = !onlyMatching || matchesTerms(p.el, terms);
      say(hit ? `lendo post ${seen}` : 'passando (fora do nicho)');
      await bump('posts');

      if (hit) await expand(p.el);
      await sleep(hit ? readTime(p.el) : rnd(900, 1800));

      if (hit && Math.random() < 0.22) {
        await scrollTo(scrollY - rnd(70, 180));
        await sleep(600, 1400);
      }
      if (hit && p.like && Math.random() < 0.72 && (await click(p.like))) {
        reactions++;
        await bump('reactions');
        say(`curtiu (${reactions})`);
        await sleep(1800, 4200);
      }
      await sleep(700, 2000);
    }
  }
}

async function doPages() {
  let followed = 0;
  for (let i = 0; i < rnd(3, 5) && followed < 2; i++) {
    const btn = Array.from(document.querySelectorAll<HTMLElement>(SEL_FOLLOW)).find((b) => {
      const r = b.getBoundingClientRect();
      return r.width > 10 && r.height > 10;
    });
    if (btn) {
      say('seguindo página');
      if (await click(btn)) {
        followed++;
        await bump('follows');
        await sleep(2500, 5000);
      }
    }
    await scrollTo(scrollY + rnd(350, 700));
    await sleep(1800, 3600);
  }
}

async function doVideos() {
  for (let i = 0; i < rnd(3, 5); i++) {
    say('assistindo vídeos');
    await scrollTo(scrollY + rnd(420, 820));
    await sleep(4500, 9500); // tempo de tela é o sinal forte aqui
  }
}

async function waitForFeed(timeout = 18000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    if (aborted) throw new Error('ABORT');
    if (document.querySelector(SEL_LIKE) || document.querySelector('[role="main"] a[href]')) {
      await sleep(900, 1700);
      return;
    }
    await wait(400);
  }
}

/* ---------- passo da vez ---------- */
export async function runWarmStep(): Promise<void> {
  const st = await getWarm();
  if (!st?.running || !st.plan?.length) return;
  aborted = false;

  if (/\/(login|checkpoint|recover)/.test(location.pathname)) {
    await setWarm(null);
    say('faça login no Facebook');
    return;
  }
  if (st.step >= st.plan.length) {
    await setWarm(null);
    say('aquecimento concluído');
    return;
  }

  const cur = st.plan[st.step];
  say(cur.term, st.step + 1, st.plan.length);
  await waitForFeed();
  await bump('searches');

  try {
    if (cur.kind === 'pages') await doPages();
    else if (cur.kind === 'videos') await doVideos();
    else if (cur.kind === 'feed') await doPosts(st.terms, true, rnd(2, 4), 14);
    else await doPosts(st.terms, false, rnd(2, 3), 8);
  } catch (e) {
    if ((e as Error).message === 'ABORT') return;
  }
  if (aborted) return;

  const next = st.step + 1;
  if (next >= st.plan.length) {
    await setWarm(null);
    say('aquecimento concluído');
    return;
  }
  await setWarm({ ...st, step: next });
  say(`próximo passo`, next + 1, st.plan.length);
  await sleep(2200, 5000);
  location.assign(st.plan[next].url);
}

/** O "parar" vem da barra; o laço em curso precisa saber na hora. */
export function watchWarmStop(): void {
  browser.storage.onChanged.addListener((ch, area) => {
    if (area !== 'local' || !ch[WARM_KEY]) return;
    const v = ch[WARM_KEY].newValue as WarmState | null;
    if (!v?.running) aborted = true;
  });
}
