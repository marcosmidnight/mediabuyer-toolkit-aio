/** Background: velocidade por aba (vale para todos os frames e continua após navegar na aba). */
import { browser } from 'wxt/browser';
import { getSettings, onSettingsChanged } from '@/core/settings';

const KEY = 'speedByTab';
const rates = new Map<number, number>();
let restored: Promise<void> | undefined;
const restore = () =>
  (restored ??= browser.storage.session
    .get(KEY)
    .then((r) => Object.entries((r[KEY] as Record<string, number>) ?? {}).forEach(([t, v]) => rates.set(Number(t), v)))
    .catch(() => {}));
const persist = () => browser.storage.session.set({ [KEY]: Object.fromEntries(rates) }).catch(() => {});

async function broadcast(tabId: number, rate: number) {
  const { speedPageClock } = await getSettings();
  await browser.tabs.sendMessage(tabId, { type: 'aio-speed', rate, timers: speedPageClock }).catch(() => {});
}

export async function speedGet(tabId: number) {
  await restore();
  const { speedPageClock } = await getSettings();
  return { rate: rates.get(tabId) ?? 1, timers: speedPageClock };
}

export async function speedSet(tabId: number, rate: number) {
  await restore();
  const r = Math.min(100, Math.max(0.25, Math.round(rate * 100) / 100 || 1));
  if (r === 1) rates.delete(tabId);
  else rates.set(tabId, r);
  void persist();
  await broadcast(tabId, r);
  return { rate: r };
}

export function startSpeed() {
  browser.tabs.onRemoved.addListener((tabId) => {
    void restore().then(() => {
      if (rates.delete(tabId)) void persist();
    });
  });
  // Ligar/desligar "acelerar timers" vale na hora para as abas aceleradas.
  onSettingsChanged(() => {
    void restore().then(() => rates.forEach((r, t) => void broadcast(t, r)));
  });
}
