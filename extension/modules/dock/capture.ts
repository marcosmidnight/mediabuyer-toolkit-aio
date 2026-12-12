/**
 * Lado da página do print: esconde a interface da AIO, carrega o conteúdo preguiçoso (rolando a
 * página uma vez), rola tela a tela a pedido do background e devolve tudo como estava no fim.
 */
const OURS = 'aio-hover-root, aio-dock-root, aio-adlib-dock, aio-ad-bar';
const MAX_H = 60000; // px de página; acima disso o print para (feeds infinitos)

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const frames = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

let restoreList: (() => void)[] = [];
let fixedHidden = false;
let saved = { x: 0, y: 0 };

function fullHeight() {
  const se = document.scrollingElement ?? document.documentElement;
  return Math.max(se.scrollHeight, document.documentElement.scrollHeight, document.body?.scrollHeight ?? 0);
}
function jump(y: number) {
  window.scrollTo({ top: y, left: 0, behavior: 'instant' as ScrollBehavior });
}
function setStyle(el: HTMLElement, prop: string, value: string) {
  const old = el.style.getPropertyValue(prop);
  const prio = el.style.getPropertyPriority(prop);
  el.style.setProperty(prop, value, 'important');
  restoreList.push(() => (old ? el.style.setProperty(prop, old, prio) : el.style.removeProperty(prop)));
}

/** Cabeçalhos fixos, botões de chat, barras de cookies: aparecem só na primeira tela. */
function hideFixed() {
  if (fixedHidden) return;
  fixedHidden = true;
  const all = document.body?.getElementsByTagName('*') ?? [];
  for (let i = 0; i < all.length && i < 30000; i++) {
    const el = all[i] as HTMLElement;
    if (!(el instanceof HTMLElement) || el.matches(OURS)) continue;
    const pos = getComputedStyle(el).position;
    if (pos !== 'fixed' && pos !== 'sticky') continue;
    const r = el.getBoundingClientRect();
    if (r.width && r.height) setStyle(el, 'visibility', 'hidden');
  }
}

export async function shotPrepare(mode: 'full' | 'visible') {
  restoreList = [];
  fixedHidden = false;
  saved = { x: scrollX, y: scrollY };
  document.querySelectorAll<HTMLElement>(OURS).forEach((el) => setStyle(el, 'display', 'none'));
  setStyle(document.documentElement, 'scroll-behavior', 'auto');
  if (document.body) setStyle(document.body, 'scroll-behavior', 'auto');

  // Página mais larga que a tela (comum no celular emulado): sem isso a janela não rola até o fim.
  const vv = window.visualViewport;
  if (vv && innerWidth > document.documentElement.clientWidth * 1.05 && vv.width < innerWidth * 0.95) {
    setStyle(document.documentElement, 'overflow-x', 'hidden');
    if (document.body) setStyle(document.body, 'overflow-x', 'hidden');
    await frames();
  }
  let fullH = Math.min(fullHeight(), MAX_H);
  if (mode === 'full' && fullH > innerHeight + 2) {
    // A página rola mesmo? (alguns sites rolam por dentro de um bloco, não pela janela)
    jump(Math.min(200, fullH - innerHeight));
    await frames();
    if (scrollY === 0) fullH = innerHeight;
    else {
      // Passa pela página para carregar imagens preguiçosas e animações de entrada.
      const limit = Math.min(MAX_H, Math.round(fullH * 1.5));
      for (let y = 0; y < Math.min(fullHeight(), limit); y += Math.round(innerHeight * 0.85)) {
        jump(y);
        await sleep(80);
      }
      jump(fullHeight());
      await sleep(400);
      jump(0);
      await sleep(300);
      fullH = Math.min(fullHeight(), limit);
    }
  }
  await frames();
  return {
    fullH: mode === 'visible' ? innerHeight : fullH,
    cssW: document.documentElement.clientWidth || innerWidth,
    viewW: innerWidth,
    viewH: innerHeight,
    dpr: devicePixelRatio,
    // Área realmente visível (no celular emulado, a página pode ser mais larga que a tela).
    vvW: window.visualViewport?.width ?? innerWidth,
    vvH: window.visualViewport?.height ?? innerHeight,
    title: document.title,
  };
}

export async function shotScroll(y: number, index: number): Promise<number> {
  jump(y);
  if (index >= 1) hideFixed();
  await frames();
  await sleep(150);
  return scrollY;
}

export function shotRestore() {
  for (const undo of restoreList.reverse()) undo();
  restoreList = [];
  jump(saved.y);
  window.scrollTo({ top: saved.y, left: saved.x, behavior: 'instant' as ScrollBehavior });
}
