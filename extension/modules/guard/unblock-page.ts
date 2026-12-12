/**
 * Desbloqueio (mundo da página). Só roda nos sites que você liberou.
 * - Botão direito, selecionar, copiar, recortar, colar e arrastar voltam a funcionar.
 * - Atalhos (Cmd/Ctrl+C, A, U, S, P, F12, Cmd+Opt+I/J/C) não são mais engolidos pela página.
 * - Anti-DevTools: laços com "debugger", detecção pelo console e pela diferença de tamanho da
 *   janela (outerWidth - innerWidth) deixam de funcionar.
 */
const BLOCKED = new Set(['contextmenu', 'copy', 'cut', 'paste', 'selectstart', 'dragstart', 'beforecopy', 'beforecut', 'beforepaste']);
const MARK = Symbol.for('aio.unblock');

export function installUnblock() {
  const W = window as unknown as Record<PropertyKey, unknown>;
  if (W[MARK]) return;
  W[MARK] = true;
  const nativeStr = (f: unknown) => Function.prototype.toString.call(f);
  const disguise = <T extends object>(f: T, orig: unknown): T => {
    const s = nativeStr(orig);
    Object.defineProperty(f, 'toString', { value: () => s, configurable: true, writable: true });
    return f;
  };

  // 1) Eventos: a página nem fica sabendo (captura na janela, antes de qualquer outro).
  const stop = (e: Event) => e.stopImmediatePropagation();
  for (const t of BLOCKED) window.addEventListener(t, stop, true);
  window.addEventListener('mousedown', (e) => e.button === 2 && e.stopImmediatePropagation(), true);
  window.addEventListener('mouseup', (e) => e.button === 2 && e.stopImmediatePropagation(), true);
  window.addEventListener(
    'keydown',
    (e) => {
      const k = e.key.toLowerCase();
      const mod = e.metaKey || e.ctrlKey;
      const devtools = (mod && e.altKey && ['i', 'j', 'c', 'u'].includes(k)) || (e.ctrlKey && e.shiftKey && ['i', 'j', 'c'].includes(k)) || k === 'f12';
      if (devtools || (mod && ['c', 'x', 'v', 'a', 'u', 's', 'p', 'f'].includes(k))) e.stopImmediatePropagation();
    },
    true,
  );
  // Se a página já tinha registrado algo antes (injeção tardia), o cancelamento é ignorado.
  const nPrevent = Event.prototype.preventDefault;
  Event.prototype.preventDefault = disguise(function preventDefault(this: Event) {
    if (BLOCKED.has(this.type) || (this.type === 'mousedown' && (this as MouseEvent).button === 2)) return;
    return nPrevent.call(this);
  }, nPrevent);
  const clearInline = () => {
    for (const el of [document, document.documentElement, document.body] as (Document | HTMLElement | null)[]) {
      if (!el) continue;
      for (const t of BLOCKED) (el as unknown as Record<string, unknown>)[`on${t}`] = null;
    }
    document.querySelectorAll('[oncontextmenu],[oncopy],[onselectstart],[ondragstart],[oncut],[onpaste]').forEach((el) => {
      for (const t of BLOCKED) el.removeAttribute(`on${t}`);
    });
  };
  clearInline();
  document.addEventListener('DOMContentLoaded', clearInline);

  // 2) Seleção de texto liberada.
  const css = document.createElement('style');
  css.textContent = '*,*::before,*::after{-webkit-user-select:text!important;user-select:text!important;-webkit-touch-callout:default!important}';
  const addCss = () => (document.head ?? document.documentElement)?.appendChild(css);
  if (document.documentElement) addCss();
  else document.addEventListener('DOMContentLoaded', addCss);

  // 3) Anti-DevTools.
  // 3a) Laços com "debugger" (o mais comum: setInterval(() => { debugger }, 100)).
  const hasDebugger = (f: unknown) => /\bdebugger\b/.test(typeof f === 'function' ? nativeStr(f) : String(f));
  for (const name of ['setInterval', 'setTimeout'] as const) {
    const orig = W[name] as (...a: unknown[]) => number;
    W[name] = disguise(function (this: unknown, fn: unknown, ...rest: unknown[]) {
      if (hasDebugger(fn)) return 0;
      return orig.call(this, fn, ...rest);
    }, orig);
  }
  const NFunction = Function;
  const strip = (args: unknown[]) => {
    if (args.length) args[args.length - 1] = String(args[args.length - 1]).replace(/\bdebugger\b/g, '');
    return args;
  };
  const FProxy: FunctionConstructor = new Proxy(NFunction, {
    apply: (t, self, args) => Reflect.apply(t, self, strip(args)),
    construct: (t, args, nt): object => Reflect.construct(t, strip(args), nt === FProxy ? t : nt),
  });
  W.Function = FProxy;
  Object.defineProperty(NFunction.prototype, 'constructor', { value: FProxy, configurable: true, writable: true });
  // 3b) Tamanho da janela: com o DevTools encaixado, outerWidth fica bem maior que innerWidth.
  Object.defineProperty(window, 'outerWidth', { get: () => window.innerWidth, configurable: true });
  Object.defineProperty(window, 'outerHeight', { get: () => window.innerHeight + 80, configurable: true });
  // 3c) Console: detectores usam getters/toString em objetos logados e o tempo do console.table.
  const c = console as unknown as Record<string, (...a: unknown[]) => void>;
  const trap = (a: unknown) => {
    if (!a || (typeof a !== 'object' && typeof a !== 'function')) return false;
    try {
      if (Object.prototype.hasOwnProperty.call(a, 'toString')) return true;
      return Object.values(Object.getOwnPropertyDescriptors(a)).some((d) => d.get);
    } catch {
      return true;
    }
  };
  for (const m of ['log', 'info', 'debug', 'warn', 'error', 'dir', 'dirxml', 'trace']) {
    const orig = c[m];
    if (typeof orig !== 'function') continue;
    c[m] = disguise(function (...args: unknown[]) {
      if (args.some(trap)) return;
      return orig.apply(console, args);
    }, orig);
  }
  for (const m of ['clear', 'table', 'profile', 'profileEnd']) if (typeof c[m] === 'function') c[m] = disguise(() => {}, c[m]);
}
