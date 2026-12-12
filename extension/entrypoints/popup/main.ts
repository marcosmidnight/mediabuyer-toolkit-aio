import { browser } from 'wxt/browser';
import { send, type BatchProgress, type ImageFormat } from '@/core/messages';
import { getSettings, initLang } from '@/core/settings';
import { applyI18n } from '@/core/i18n';
import { t } from './i18n';
import { hydrate } from '@/core/ui';
import { collectImagesInPage, type CollectedImage } from '@/modules/images/collect';
import { initVideos, setupTabs } from './videos';

await initLang();
applyI18n(document, t);
hydrate();
const $ = <T extends HTMLElement>(sel: string) => document.querySelector(sel) as T;
const grid = $<HTMLDivElement>('#grid');
const status = $<HTMLParagraphElement>('#status');
const minInput = $<HTMLInputElement>('#min');
const allBox = $<HTMLInputElement>('#all');
const fmtSel = $<HTMLSelectElement>('#fmt');
const goBtn = $<HTMLButtonElement>('#go');
const empty = $<HTMLDivElement>('#empty');
const emptyText = $<HTMLSpanElement>('#emptyText');
const iCount = $<HTMLSpanElement>('#iCount');
let busy = false;
const showEmpty = (text: string) => {
  emptyText.textContent = text;
  empty.hidden = false;
  grid.hidden = true;
  allBox.disabled = true;
};

interface Item extends CollectedImage {
  card: HTMLDivElement;
  box: HTMLInputElement;
  dimsEl: HTMLSpanElement;
  selected: boolean;
  broken: boolean;
}

let items: Item[] = [];
let pageUrl: string | undefined;

$('#opts').addEventListener('click', () => browser.runtime.openOptionsPage());
const visible = (it: Item) => {
  const min = Number(minInput.value) || 0;
  // Dimensão 0 = ainda não sabemos; mostra até a miniatura carregar.
  return !it.broken && (it.w === 0 || (it.w >= min && it.h >= min));
};

function refresh() {
  let shown = 0;
  let sel = 0;
  for (const it of items) {
    const v = visible(it);
    it.card.hidden = !v;
    if (v) shown++;
    if (v && it.selected) sel++;
  }
  allBox.checked = shown > 0 && sel === shown;
  allBox.indeterminate = sel > 0 && sel < shown;
  allBox.disabled = shown === 0;
  goBtn.disabled = sel === 0 || busy;
  goBtn.querySelector('span')!.textContent = sel ? t('downloadN', { n: sel }) : t('download');
  iCount.textContent = shown ? String(shown) : '';
  if (!busy) status.textContent = sel ? t('selected', { sel, shown }) : shown ? `${t('imagesCount', { n: shown })}${items.length > shown ? t('hiddenSmaller', { n: items.length - shown }) : ''}` : t('noImages');
  empty.hidden = shown > 0;
  grid.hidden = shown === 0;
  if (!shown) emptyText.textContent = items.length ? t('noneAtMin') : t('pageNoImages');
}

function render(list: CollectedImage[]) {
  grid.innerHTML = '';
  items = list.map((c) => {
    const card = document.createElement('div');
    card.className = 'card';
    card.title = c.alt || c.url;
    const img = document.createElement('img');
    img.loading = 'lazy';
    img.referrerPolicy = 'no-referrer';
    img.src = c.url;
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.className = 'check';
    box.setAttribute('aria-label', t('select'));
    const dimsEl = document.createElement('span');
    dimsEl.className = 'dims';
    dimsEl.textContent = c.w ? `${c.w} × ${c.h}` : '…';
    card.append(img, box, dimsEl);
    grid.appendChild(card);

    const it: Item = { ...c, card, box, dimsEl, selected: false, broken: false };
    img.addEventListener('load', () => {
      if (!it.w) {
        it.w = img.naturalWidth;
        it.h = img.naturalHeight;
        dimsEl.textContent = `${it.w} × ${it.h}`;
        refresh();
      }
    });
    img.addEventListener('error', () => {
      // Algumas CDNs recusam fora da página; ainda dá para tentar baixar.
      card.classList.add('broken');
      dimsEl.textContent = t('noPreview');
    });
    const toggle = (v: boolean) => {
      it.selected = v;
      box.checked = v;
      card.classList.toggle('sel', v);
      refresh();
    };
    card.addEventListener('click', (e) => {
      if (e.target !== box) toggle(!it.selected);
    });
    box.addEventListener('change', () => toggle(box.checked));
    return it;
  });
  refresh();
}

allBox.addEventListener('change', () => {
  for (const it of items) {
    if (!visible(it)) continue;
    it.selected = allBox.checked;
    it.box.checked = allBox.checked;
    it.card.classList.toggle('sel', allBox.checked);
  }
  refresh();
});
minInput.addEventListener('input', refresh);

goBtn.addEventListener('click', async () => {
  const chosen = items.filter((it) => it.selected && visible(it)).map((it) => ({ url: it.url }));
  if (!chosen.length) return;
  busy = true;
  goBtn.disabled = true;
  status.textContent = t('downloading', { done: 0, total: chosen.length });
  try {
    const r = await send<{ ok: boolean; done: number; failed: number; total: number }>({
      type: 'download-images',
      items: chosen,
      format: fmtSel.value as ImageFormat,
      pageUrl,
    });
    busy = false;
    refresh();
    status.textContent = `${t('saved', { n: r.total - r.failed })}${r.failed ? t('failed', { n: r.failed }) : ''}`;
  } catch (e) {
    busy = false;
    refresh();
    status.textContent = t('error', { msg: (e as Error).message });
  }
});

browser.runtime.onMessage.addListener((m: BatchProgress) => {
  if (m?.type === 'batch-progress') status.textContent = `${t('downloading', { done: m.done, total: m.total })}${m.failed ? t('failed', { n: m.failed }) : ''}`;
});

async function init() {
  const s = await getSettings();
  minInput.value = String(s.minSize);
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  pageUrl = tab?.url;
  setupTabs();
  void initVideos(tab?.id);
  if (!tab?.id || !/^(https?|file):/.test(tab.url ?? '')) {
    status.textContent = t('unavailable');
    showEmpty(t('internalPages'));
    return;
  }
  try {
    const results = await browser.scripting.executeScript({
      target: { tabId: tab.id, allFrames: true },
      func: collectImagesInPage,
    });
    const merged = new Map<string, CollectedImage>();
    for (const r of results) {
      for (const c of (r.result as CollectedImage[] | undefined) ?? []) {
        const prev = merged.get(c.url);
        if (!prev || c.w * c.h > prev.w * prev.h) merged.set(c.url, c);
      }
    }
    // Maiores primeiro; desconhecidas no fim.
    render([...merged.values()].sort((a, b) => b.w * b.h - a.w * a.h));
  } catch (e) {
    status.textContent = t('unavailable');
    showEmpty(t('cantRead', { msg: (e as Error).message }));
  }
}

void init();
