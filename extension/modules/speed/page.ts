/**
 * Velocidade universal (roda no mundo da página, antes de qualquer script dela).
 *
 * Vídeos e áudios sempre; por padrão também o RELÓGIO da página (pode desligar). setTimeout/setInterval passam por um
 * agendador próprio (até os timers já armados são reagendados quando a velocidade muda), e
 * Date, performance.now e requestAnimationFrame seguem um relógio virtual. Assim um contador
 * programado para 40 minutos chega ao fim em 2 minutos a 20×.
 *
 * Vídeos e áudios: mesmo método do Global Speed (velocidade reaplicada a cada segundo e a cada
 * evento do vídeo, modo fantasma para o player). Máximo do Chrome: 16×.
 *
 * Em 1× tudo se comporta como o original.
 */

type Timer = {
  fn: TimerHandler;
  args: unknown[];
  delay: number; // ms virtuais
  due: number; // instante virtual (escala de performance.now)
  repeat: boolean;
  native?: number;
};

const MEDIA_MAX = 16;

export function installSpeed(roots: Set<ShadowRoot>) {
  const W = window;
  // Os tipos do Node se misturam aos do navegador em setTimeout; aqui é sempre o do navegador.
  const G = W as unknown as Record<string, unknown>;
  const nST = W.setTimeout.bind(W);
  const nCT = W.clearTimeout.bind(W);
  const nRAF = W.requestAnimationFrame?.bind(W);
  const perf = W.performance;
  const nNow = perf.now.bind(perf);
  const NDate = W.Date;
  const nDateNow = NDate.now;
  const nativeStr = (f: { toString(): string }) => Function.prototype.toString.call(f);

  // ---------- relógio virtual ----------
  let rate = 1;
  let timersOn = true;
  let baseReal = nNow();
  let baseVirt = baseReal;
  const clockRate = () => (timersOn ? rate : 1);
  const vnow = () => baseVirt + (nNow() - baseReal) * clockRate();
  const epochOffset = nDateNow() - nNow(); // Date.now() = epochOffset + performance.now()

  // ---------- timers ----------
  const timers = new Map<number, Timer>();
  let nextId = 1;
  const MAX_DELAY = 2_147_483_647;

  function fire(id: number) {
    const t = timers.get(id);
    if (!t) return;
    const left = t.due - vnow();
    if (left > 1) return arm(id, t); // acordou cedo (velocidade mudou, ou atraso gigante)
    if (t.repeat) {
      t.due = Math.max(t.due + Math.max(t.delay, 1), vnow());
      arm(id, t);
    } else timers.delete(id);
    if (typeof t.fn === 'function') t.fn.apply(W, t.args);
    else (0, eval)(String(t.fn));
  }
  function arm(id: number, t: Timer) {
    const real = Math.min(MAX_DELAY, Math.max(0, (t.due - vnow()) / clockRate()));
    t.native = nST(() => fire(id), real);
  }
  function add(fn: TimerHandler, delay: unknown, args: unknown[], repeat: boolean) {
    const d = Math.max(0, Number(delay) || 0);
    const id = nextId++;
    const t: Timer = { fn, args, delay: d, due: vnow() + d, repeat };
    timers.set(id, t);
    arm(id, t);
    return id;
  }
  function clear(id: unknown) {
    const t = timers.get(id as number);
    if (t) {
      if (t.native != null) nCT(t.native);
      timers.delete(id as number);
    } else if (id != null) nCT(id as number);
  }

  const wrap = <T extends (...a: never[]) => unknown>(orig: { toString(): string }, f: T): T => {
    const s = nativeStr(orig);
    Object.defineProperty(f, 'toString', { value: () => s, configurable: true, writable: true });
    return f;
  };
  G.setTimeout = wrap(W.setTimeout, function setTimeout(fn: TimerHandler, delay?: number, ...args: unknown[]) {
    return add(fn, delay, args, false);
  });
  G.setInterval = wrap(W.setInterval, function setInterval(fn: TimerHandler, delay?: number, ...args: unknown[]) {
    return add(fn, delay, args, true);
  });
  G.clearTimeout = wrap(W.clearTimeout, function clearTimeout(id?: number) {
    clear(id);
  });
  G.clearInterval = wrap(W.clearInterval, function clearInterval(id?: number) {
    clear(id);
  });

  if (nRAF) {
    W.requestAnimationFrame = wrap(W.requestAnimationFrame, function requestAnimationFrame(cb: FrameRequestCallback) {
      return nRAF((ts) => cb(rate === 1 || !timersOn ? ts + (baseVirt - baseReal) : baseVirt + (ts - baseReal) * clockRate()));
    });
  }

  // Date e performance.now só são trocados na primeira mudança de velocidade (páginas comuns nem notam).
  let clockInstalled = false;
  function installClock() {
    if (clockInstalled) return;
    clockInstalled = true;
    Performance.prototype.now = wrap(Performance.prototype.now, function now() {
      return vnow();
    });
    const vEpoch = () => epochOffset + vnow();
    const FakeDate = function Date(this: unknown, ...a: unknown[]) {
      if (!new.target) return new NDate(vEpoch()).toString();
      return a.length ? Reflect.construct(NDate, a, new.target) : Reflect.construct(NDate, [vEpoch()], new.target);
    } as unknown as DateConstructor;
    Object.setPrototypeOf(FakeDate, NDate);
    Object.defineProperty(FakeDate, 'prototype', { value: NDate.prototype });
    Object.defineProperty(FakeDate, 'now', { value: wrap(NDate.now, () => Math.round(vEpoch())), configurable: true, writable: true });
    Object.defineProperty(FakeDate, 'toString', { value: () => nativeStr(NDate), configurable: true, writable: true });
    W.Date = FakeDate;
  }

  // ---------- vídeo e áudio (como o Global Speed) ----------
  // A velocidade real fica travada: é reaplicada a cada segundo e a cada evento do vídeo
  // (play, troca de fonte, seek, ratechange), porque players como o da VTurb recarregam a fonte
  // e o Chrome volta para defaultPlaybackRate. "Modo fantasma": a página lê a velocidade que ela
  // mesma definiu e não recebe os ratechange causados por nós.
  const descRate = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'playbackRate')!;
  const descDef = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'defaultPlaybackRate')!;
  const pageRate = new WeakMap<HTMLMediaElement, number>();
  const pageDef = new WeakMap<HTMLMediaElement, number>();
  const known = new Set<WeakRef<HTMLMediaElement>>();
  const seen = new WeakSet<HTMLMediaElement>();
  const forced = () => rate !== 1;
  const target = () => Math.min(rate, MEDIA_MAX);
  const apply = (m: HTMLMediaElement) => {
    try {
      if (forced()) {
        const t = target();
        if (descDef.get!.call(m) !== t) descDef.set!.call(m, t);
        if (descRate.get!.call(m) !== t) descRate.set!.call(m, t);
      } else {
        const d = pageDef.get(m) ?? 1;
        const r = pageRate.get(m) ?? d;
        if (descDef.get!.call(m) !== d) descDef.set!.call(m, d);
        if (descRate.get!.call(m) !== r) descRate.set!.call(m, r);
      }
    } catch {
      /* mídia sem suporte à velocidade (ex.: fonte ao vivo travada) */
    }
  };
  const track = (m: unknown) => {
    if (!(m instanceof HTMLMediaElement)) return;
    if (!seen.has(m)) {
      seen.add(m);
      known.add(new WeakRef(m));
    }
    if (forced()) apply(m);
  };
  for (const [key, d, store] of [
    ['playbackRate', descRate, pageRate],
    ['defaultPlaybackRate', descDef, pageDef],
  ] as const) {
    Object.defineProperty(HTMLMediaElement.prototype, key, {
      configurable: true,
      enumerable: true,
      get() {
        if (!forced()) return d.get!.call(this);
        return store.get(this) ?? (key === 'playbackRate' ? (pageDef.get(this) ?? 1) : 1);
      },
      set(v: number) {
        // Valida como o nativo (lança o mesmo erro para valores inválidos) sem mexer no vídeo.
        if (!Number.isFinite(Number(v))) return d.set!.call(this, v);
        store.set(this, Number(v));
        if (!forced()) d.set!.call(this, v);
        else track(this);
      },
    });
  }
  for (const name of ['play', 'load', 'pause'] as const) {
    const orig = HTMLMediaElement.prototype[name] as (this: HTMLMediaElement) => unknown;
    (HTMLMediaElement.prototype as unknown as Record<string, unknown>)[name] = wrap(orig, function (this: HTMLMediaElement) {
      const out = orig.call(this);
      track(this);
      return out;
    });
  }
  const REAPPLY = ['play', 'playing', 'loadstart', 'loadedmetadata', 'loadeddata', 'canplay', 'durationchange', 'seeked', 'emptied', 'pause'];
  const onMedia = (e: Event) => track(e.target);
  const onRate = (e: Event) => {
    const m = e.target;
    if (!(m instanceof HTMLMediaElement) || !forced()) return;
    track(m);
    e.stopImmediatePropagation(); // a página não fica sabendo
  };
  const listen = (t: Window | ShadowRoot) => {
    for (const ev of REAPPLY) t.addEventListener(ev, onMedia, { capture: true, passive: true });
    t.addEventListener('ratechange', onRate, { capture: true });
  };
  listen(W);
  const hookRoot = (r: ShadowRoot) => listen(r);
  roots.forEach(hookRoot);

  function allMedia(): HTMLMediaElement[] {
    const out = new Set<HTMLMediaElement>();
    document.querySelectorAll('video, audio').forEach((m) => out.add(m as HTMLMediaElement));
    roots.forEach((r) => r.querySelectorAll('video, audio').forEach((m) => out.add(m as HTMLMediaElement)));
    for (const ref of known) {
      const m = ref.deref();
      if (m) out.add(m);
      else known.delete(ref);
    }
    return [...out];
  }
  // Reaplica a cada segundo real enquanto a velocidade não for 1×.
  let keeper: number | undefined;
  const keep = () => {
    if (!forced()) return (keeper = undefined);
    allMedia().forEach(apply);
    keeper = nST(keep, 1000);
  };

  // ---------- controle ----------
  function setRate(r: number, timers_: boolean) {
    r = Math.min(100, Math.max(0.0625, r || 1));
    if (r === rate && timers_ === timersOn) return;
    // Ancora o relógio virtual no instante da mudança (o tempo nunca volta para trás).
    const v = vnow();
    baseReal = nNow();
    baseVirt = v;
    rate = r;
    timersOn = timers_;
    if (r !== 1 && timersOn) installClock();
    for (const [id, t] of timers) {
      if (t.native != null) nCT(t.native);
      arm(id, t);
    }
    allMedia().forEach(apply);
    if (forced() && keeper === undefined) keeper = nST(keep, 1000);
  }

  document.addEventListener('aio:speed', (e) => {
    const [r, t] = String((e as CustomEvent).detail ?? '').split('|');
    setRate(Number(r), t !== '0');
  });

  return { hookRoot };
}
