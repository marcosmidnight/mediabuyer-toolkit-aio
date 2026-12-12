/** Aba "Vídeos" do popup. */
import { browser } from 'wxt/browser';
import { send } from '@/core/messages';
import { icon } from '@/core/ui';
import type { MediaView, VideoJob } from '@/modules/video/types';
import { t } from './i18n';

const $ = <T extends HTMLElement>(sel: string) => document.querySelector(sel) as T;

const mb = (n?: number) => (n ? `${(n / 1048576).toFixed(n > 104857600 ? 0 : 1)} MB` : '');
const mmss = (s?: number) => (s ? `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}` : '');

function fileLabel(url: string): string {
  try {
    const u = new URL(url);
    const parts = u.pathname.split('/').filter(Boolean).map((x) => {
      try {
        return decodeURIComponent(x);
      } catch {
        return x;
      }
    });
    const last = parts.pop() ?? '';
    // Nomes genéricos (index.m3u8, master.m3u8…) ganham a pasta para diferenciar.
    if (/^(index|master|playlist|manifest|chunklist|prog_index|video)[^/]*\.(m3u8|mpd)$/i.test(last) && parts.length) return `${parts.pop()}/${last}`;
    return last.length > 4 ? last : u.hostname;
  } catch {
    return url;
  }
}

function badge(v: MediaView): string {
  if (v.kind === 'hls') return /^https?:\/\/cdn\.converteai\.net\//.test(v.url) ? 'VSL' : 'HLS';
  if (v.kind === 'dash') return 'DASH';
  if (v.kind === 'split') return 'V+A';
  if (v.mime.startsWith('audio/')) return t('audio');
  return (v.mime.split('/')[1] || t('video')).toUpperCase().slice(0, 5);
}

let tabId: number | undefined;

export function setupTabs() {
  document.querySelectorAll<HTMLButtonElement>('.tab[data-tab]').forEach((b) =>
    b.addEventListener('click', () => {
      document.querySelectorAll('.tab[data-tab]').forEach((x) => x.classList.toggle('on', x === b));
      document.querySelectorAll<HTMLElement>('section[data-section]').forEach((s) => (s.hidden = s.dataset.section !== b.dataset.tab));
    }),
  );
}

function renderList(items: MediaView[]) {
  const list = items.filter((v) => !v.hidden);
  $('#vCount').textContent = list.length ? String(list.length) : '';
  const ul = $<HTMLUListElement>('#vList');
  ul.innerHTML = '';
  $('#vEmpty').hidden = list.length > 0;
  for (const v of list) {
    const li = document.createElement('li');
    li.className = 'vrow';
    const meta = [v.kind === 'file' || v.kind === 'split' ? mb(v.size) : '', mmss(v.duration), v.variants && v.variants.length > 1 ? t('qualities', { n: v.variants.length }) : '', v.mergesAudio ? t('mergesAudio') : ''].filter(Boolean).join(' · ');
    li.innerHTML = `<span class="fmt"></span><div class="vinfo"><div class="vname"></div><div class="vmeta"></div><div class="vnote"></div></div><div class="vact"></div>`;
    (li.querySelector('.fmt') as HTMLElement).textContent = badge(v);
    (li.querySelector('.vname') as HTMLElement).textContent = fileLabel(v.url);
    (li.querySelector('.vname') as HTMLElement).title = v.url;
    (li.querySelector('.vmeta') as HTMLElement).textContent = meta;
    (li.querySelector('.vnote') as HTMLElement).textContent = v.note ?? '';
    const act = li.querySelector('.vact') as HTMLElement;

    let select: HTMLSelectElement | undefined;
    if (v.variants && v.variants.length > 1) {
      select = document.createElement('select');
      for (const q of v.variants) {
        const o = new Option(q.label, q.value);
        o.disabled = !!q.disabled;
        select.add(o);
      }
      const firstOk = v.variants.findIndex((q) => !q.disabled);
      if (firstOk >= 0) select.selectedIndex = firstOk;
      act.appendChild(select);
    }
    const btn = document.createElement('button');
    btn.className = 'btn primary sm';
    btn.innerHTML = `${icon('download')}<span>${t('download')}</span>`;
    btn.title = t('bestQuality');
    btn.disabled = !!v.blocked;
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      try {
        await send({ type: 'video-download', tabId: tabId!, key: v.key, variantUrl: select?.value });
      } catch (e) {
        (li.querySelector('.vnote') as HTMLElement).textContent = t('error', { msg: (e as Error).message });
      } finally {
        btn.disabled = false;
      }
    });
    act.appendChild(btn);
    ul.appendChild(li);
  }
}

function renderJobs(jobs: VideoJob[]) {
  $('#vJobsWrap').hidden = jobs.length === 0;
  if (jobs.length) $('#vEmpty').hidden = true;
  const ul = $<HTMLUListElement>('#vJobs');
  ul.innerHTML = '';
  for (const j of [...jobs].reverse()) {
    const li = document.createElement('li');
    li.className = 'jrow';
    const active = ['preparando', 'baixando', 'juntando', 'salvando'].includes(j.phase);
    const pct = j.total ? Math.round((j.done / j.total) * 100) : 0;
    li.innerHTML = `<div class="jtop"><span class="jname"></span><span class="jphase tag"></span></div><div class="track"><i class="fill"></i></div><div class="jbot"><span class="jinfo"></span></div>`;
    (li.querySelector('.jname') as HTMLElement).textContent = j.label;
    (li.querySelector('.jname') as HTMLElement).title = j.filename;
    const phase = li.querySelector('.jphase') as HTMLElement;
    phase.textContent = j.phase === 'baixando' && j.total ? `${pct}%` : t(`ph_${j.phase}` as Parameters<typeof t>[0]);
    phase.classList.toggle('err', j.phase === 'erro');
    phase.classList.toggle('ok', j.phase === 'concluido');
    phase.classList.toggle('info', active);
    const bar = li.querySelector('.track') as HTMLElement;
    const fill = bar.querySelector('.fill') as HTMLElement;
    const known = j.phase === 'concluido' || !!j.total;
    fill.style.width = `${j.phase === 'concluido' ? 100 : pct}%`;
    bar.classList.toggle('indet', !known); // sem total: barra indeterminada
    bar.classList.toggle('done', j.phase === 'concluido');
    bar.hidden = !active && j.phase !== 'concluido';
    (li.querySelector('.jinfo') as HTMLElement).textContent =
      j.error ?? (j.phase === 'concluido' ? `Downloads/${j.filename}` : [j.total ? t('segments', { done: j.done, total: j.total }) : '', mb(j.bytes)].filter(Boolean).join(' · '));
    if (active) {
      const c = document.createElement('button');
      c.className = 'linkbtn';
      c.textContent = t('cancel');
      c.addEventListener('click', () => send({ type: 'video-cancel', id: j.id }));
      li.querySelector('.jbot')!.appendChild(c);
    }
    ul.appendChild(li);
  }
}

export async function initVideos(id: number | undefined) {
  tabId = id;
  $('#vClear').addEventListener('click', () => send({ type: 'video-clear' }));
  browser.runtime.onMessage.addListener((m: { type: string; jobs?: VideoJob[] }) => {
    if (m?.type === 'video-jobs' && m.jobs) renderJobs(m.jobs);
  });
  if (tabId == null) {
    $('#vEmpty').hidden = false;
    return;
  }
  try {
    const r = await send<{ ok: boolean; items: MediaView[]; jobs: VideoJob[] }>({ type: 'video-list', tabId });
    renderList(r.items);
    renderJobs(r.jobs);
  } catch (e) {
    $('#vEmpty').hidden = false;
    $('#vStatus').textContent = t('error', { msg: (e as Error).message });
  }
}
