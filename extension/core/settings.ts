import { browser } from 'wxt/browser';
import { setLang, type Lang } from './i18n';

export type DockPosition = 'tl' | 'tc' | 'tr' | 'ml' | 'mr' | 'bl' | 'bc' | 'br';
export const DOCK_POSITIONS: DockPosition[] = ['tl', 'tc', 'tr', 'ml', 'mr', 'bl', 'bc', 'br'];

export interface Settings {
  /** Idioma da interface. Padrão: inglês. */
  language: Lang;
  /** Pasta dentro de Downloads onde tudo é salvo. */
  baseFolder: string;
  /** Modelo do caminho. Variáveis: {site} {date} {time} {name} */
  template: string;
  /** Mostra o botão sobre as imagens ao passar o mouse. */
  hoverEnabled: boolean;
  /** Tamanho mínimo (px, largura e altura na tela) para mostrar o botão. */
  minSize: number;
  /** Perguntar onde salvar a cada download individual. */
  saveAs: boolean;
  /** Qualidade de JPG/WebP na conversão (0–1). */
  jpgQuality: number;
  /** Sites onde o botão não aparece (um domínio por item). */
  blockedSites: string[];
  /** Barra fixa no centro inferior das páginas (print, vídeo). */
  dockEnabled: boolean;
  /** Onde a barra fica: cantos, meio das bordas de cima e de baixo, ou meio das laterais (vertical). */
  dockPosition: DockPosition;
  /** Sites onde a barra fica escondida. */
  dockHiddenSites: string[];
  /** Formato do print de página. */
  shotFormat: 'png' | 'jpg';
  /** Aparelho emulado no modo mobile. */
  mobileDevice: 'iphone' | 'android';
  /** A velocidade também acelera o relógio e os timers da página (além de vídeos e áudios). */
  speedPageClock: boolean;
  /** Bloquear redirecionamentos que a página tenta fazer sem um clique seu. */
  antiRedirect: boolean;
  /** Sites onde os redirecionamentos sempre passam. */
  redirectAllowSites: string[];
  /** Sites com botão direito, copiar, atalhos e DevTools desbloqueados. */
  unblockSites: string[];
  /** No feed do Facebook: apaga os posts orgânicos e detalha os anúncios. */
  adSpotlight: boolean;
  /** Último nicho usado no aquecimento, para a barra já abrir nele. */
  warmNiche: string;
}

export const DEFAULTS: Settings = {
  language: 'en',
  baseFolder: 'AIO',
  template: '{site}/{date}_{name}',
  hoverEnabled: true,
  minSize: 100,
  saveAs: false,
  jpgQuality: 0.92,
  blockedSites: [],
  dockEnabled: true,
  dockPosition: 'bc',
  dockHiddenSites: [],
  shotFormat: 'png',
  mobileDevice: 'iphone',
  speedPageClock: true,
  antiRedirect: true,
  redirectAllowSites: [],
  unblockSites: [],
  adSpotlight: false,
  warmNiche: 'marketing',
};

export async function getSettings(): Promise<Settings> {
  const r = await browser.storage.sync.get('settings');
  const s = { ...DEFAULTS, ...((r.settings as Partial<Settings> | undefined) ?? {}) };
  setLang(s.language);
  return s;
}

export async function saveSettings(patch: Partial<Settings>): Promise<Settings> {
  const next = { ...(await getSettings()), ...patch };
  await browser.storage.sync.set({ settings: next });
  return next;
}

export function onSettingsChanged(cb: (s: Settings) => void): void {
  browser.storage.onChanged.addListener((changes, area) => {
    if (area === 'sync' && changes.settings) {
      const s = { ...DEFAULTS, ...((changes.settings.newValue as Partial<Settings>) ?? {}) };
      setLang(s.language);
      cb(s);
    }
  });
}

export function isSiteBlocked(s: Settings, hostname: string, list: string[] = s.blockedSites): boolean {
  return list.some((b) => {
    const d = b.trim().toLowerCase().replace(/^www\./, '');
    return d !== '' && (hostname === d || hostname.endsWith('.' + d));
  });
}

/**
 * Carrega o idioma escolhido antes de a tela desenhar qualquer texto e acompanha as trocas.
 * Chame no começo de cada entrypoint (background, scripts das páginas, popup, configurações).
 */
let langWatch = false;
export async function initLang(): Promise<void> {
  await getSettings();
  if (langWatch) return;
  langWatch = true;
  browser.storage.onChanged.addListener((changes, area) => {
    if (area === 'sync' && changes.settings) setLang((changes.settings.newValue as Partial<Settings> | undefined)?.language);
  });
}
