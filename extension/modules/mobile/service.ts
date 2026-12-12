/**
 * Modo mobile: a mesma emulação de dispositivo do DevTools (chrome.debugger), numa janela
 * do tamanho do celular. Troca User-Agent e Client Hints (o servidor entrega a versão mobile),
 * densidade de tela, viewport mobile (respeita <meta viewport>) e toque (pointer: coarse).
 * Enquanto está ligado, o Chrome mostra o aviso "começou a depurar este navegador".
 */
import { browser } from 'wxt/browser';
import { strings } from '@/core/i18n';
import { getSettings } from '@/core/settings';

const t = strings({
  en: {
    webOnly: 'Mobile mode works on web pages (http/https)',
    windowFailed: 'Couldn’t open the phone window',
    closeDevTools: 'Close DevTools on this page and try again',
  },
  pt: {
    webOnly: 'O modo mobile funciona em páginas da web (http/https)',
    windowFailed: 'Não consegui abrir a janela do celular',
    closeDevTools: 'Feche o DevTools desta página e tente de novo',
  },
  de: {
    webOnly: 'Der Mobilmodus funktioniert auf Webseiten (http/https)',
    windowFailed: 'Das Handy-Fenster konnte nicht geöffnet werden',
    closeDevTools: 'Schließ die DevTools auf dieser Seite und versuch es nochmal',
  },
});

export type MobileDevice = 'iphone' | 'android';

interface Device {
  label: string;
  width: number;
  height: number;
  dpr: number;
  ua: string;
  platform: string;
  metadata?: Record<string, unknown>;
}

function chromeMajor() {
  return /Chrome\/(\d+)/.exec(navigator.userAgent)?.[1] ?? '131';
}

function device(kind: MobileDevice): Device {
  if (kind === 'android') {
    const v = chromeMajor();
    return {
      label: 'Android (Pixel 8)',
      width: 412,
      height: 915,
      dpr: 2.625,
      ua: `Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${v}.0.0.0 Mobile Safari/537.36`,
      platform: 'Linux armv81',
      metadata: {
        brands: [
          { brand: 'Chromium', version: v },
          { brand: 'Google Chrome', version: v },
          { brand: 'Not_A Brand', version: '24' },
        ],
        fullVersion: `${v}.0.0.0`,
        platform: 'Android',
        platformVersion: '14.0.0',
        architecture: '',
        model: 'Pixel 8',
        mobile: true,
      },
    };
  }
  return {
    label: 'iPhone 15 Pro',
    width: 393,
    height: 852,
    dpr: 3,
    // Safari do iOS 26 (a Apple congelou "18_6" no User-Agent).
    ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1',
    platform: 'iPhone',
    // O Safari não manda Client Hints, mas quem lê navigator.userAgentData precisa ver "mobile".
    metadata: { brands: [], fullVersion: '', platform: 'iOS', platformVersion: '18.6', architecture: '', model: 'iPhone', mobile: true },
  };
}

interface Session {
  tabId: number;
  windowId: number;
  device: MobileDevice;
}
const sessions = new Map<number, Session>(); // por aba

const KEY = 'mobileSessions';
async function persist() {
  await browser.storage.session.set({ [KEY]: [...sessions.values()] }).catch(() => {});
}
let restored: Promise<void> | undefined;
function restore() {
  restored ??= browser.storage.session
    .get(KEY)
    .then((r) => {
      for (const s of (r[KEY] as Session[] | undefined) ?? []) sessions.set(s.tabId, s);
    })
    .catch(() => {});
  return restored;
}

const cmd = <T = unknown>(tabId: number, method: string, params?: Record<string, unknown>) =>
  browser.debugger.sendCommand({ tabId }, method, params) as Promise<T>;

async function emulate(tabId: number, d: Device) {
  await cmd(tabId, 'Emulation.setUserAgentOverride', { userAgent: d.ua, platform: d.platform, ...(d.metadata ? { userAgentMetadata: d.metadata } : {}) });
  // height 0 = a altura real da janela (o aviso do Chrome no topo come um pouco dela).
  await cmd(tabId, 'Emulation.setDeviceMetricsOverride', {
    width: d.width,
    height: 0,
    deviceScaleFactor: d.dpr,
    mobile: true,
    screenWidth: d.width,
    screenHeight: d.height,
    screenOrientation: { type: 'portraitPrimary', angle: 0 },
  });
  await cmd(tabId, 'Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
}

const notify = (tabId: number, active: boolean) =>
  browser.tabs.sendMessage(tabId, { type: 'aio-mobile-state', active }, { frameId: 0 }).catch(() => {});

/** Abre a página da aba numa janela de celular. */
export async function openMobile(srcTabId: number): Promise<{ device: string }> {
  await restore();
  const src = await browser.tabs.get(srcTabId);
  if (!src.url || !/^https?:/.test(src.url)) throw new Error(t('webOnly'));
  const s = await getSettings();
  const d = device(s.mobileDevice);

  const win = await browser.windows.create({ url: 'about:blank', type: 'popup', width: d.width, height: d.height, focused: true });
  const tabId = win?.tabs?.[0]?.id;
  if (!win?.id || tabId == null) throw new Error(t('windowFailed'));
  try {
    await browser.debugger.attach({ tabId }, '1.3');
  } catch (e) {
    await browser.windows.remove(win.id).catch(() => {});
    const m = String((e as Error).message);
    throw new Error(/already attached|Another debugger/i.test(m) ? t('closeDevTools') : m);
  }
  sessions.set(tabId, { tabId, windowId: win.id, device: s.mobileDevice });
  void persist();

  // Ajusta a janela para a área da página ficar com a largura e a altura do aparelho.
  await new Promise((r) => setTimeout(r, 250));
  const ev = await cmd<{ result: { value: number[] } }>(tabId, 'Runtime.evaluate', { expression: '[outerWidth - innerWidth, outerHeight - innerHeight]', returnByValue: true }).catch(() => undefined);
  const [dw, dh] = ev?.result?.value ?? [0, 80];
  const screen = await cmd<{ result: { value: number } }>(tabId, 'Runtime.evaluate', { expression: 'screen.availHeight', returnByValue: true }).catch(() => undefined);
  const maxH = screen?.result?.value ? screen.result.value - 20 : 2000;
  await browser.windows.update(win.id, { width: d.width + dw, height: Math.min(d.height + dh, maxH) }).catch(() => {});

  await emulate(tabId, d);
  await browser.tabs.update(tabId, { url: src.url });
  return { device: d.label };
}

export async function exitMobile(tabId: number) {
  await restore();
  const s = sessions.get(tabId);
  if (!s) return;
  await browser.windows.remove(s.windowId).catch(() => {});
}

/** Na janela mobile, a captura vem da própria emulação (a da janela não corresponde à tela emulada). */
export async function captureMobile(tabId: number, format: 'png' | 'jpeg'): Promise<string | undefined> {
  await restore();
  if (!sessions.has(tabId)) return undefined;
  const r = await cmd<{ data: string }>(tabId, 'Page.captureScreenshot', { format, ...(format === 'jpeg' ? { quality: 92 } : {}), fromSurface: true });
  return `data:image/${format};base64,${r.data}`;
}

export async function mobileState(tabId: number) {
  await restore();
  const s = sessions.get(tabId);
  return { active: !!s, device: s ? device(s.device).label : '' };
}

export function startMobile() {
  browser.debugger.onDetach.addListener((source: { tabId?: number }, reason: string) => {
    const tabId = source.tabId;
    if (tabId == null) return;
    void restore().then(() => {
      if (!sessions.delete(tabId)) return;
      void persist();
      // "Cancelar" na faixa do Chrome desliga a emulação: a janela vira desktop.
      if (reason !== 'target_closed') void notify(tabId, false);
    });
  });
  browser.windows.onRemoved.addListener((windowId) => {
    void restore().then(() => {
      for (const s of sessions.values())
        if (s.windowId === windowId) {
          sessions.delete(s.tabId);
          void browser.debugger.detach({ tabId: s.tabId }).catch(() => {});
        }
      void persist();
    });
  });
}
