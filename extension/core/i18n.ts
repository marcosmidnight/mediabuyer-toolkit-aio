/**
 * Idiomas da interface: inglês (padrão), português do Brasil e alemão.
 *
 * Cada tela define os próprios textos ao lado do código, com `strings({ en, pt, de })`:
 *
 *   const t = strings({
 *     en: { save: 'Save', count: (v) => `${v.n} ${v.n === 1 ? 'image' : 'images'}` },
 *     pt: { save: 'Salvar', count: (v) => `${v.n} ${v.n === 1 ? 'imagem' : 'imagens'}` },
 *     de: { save: 'Speichern', count: (v) => `${v.n} ${v.n === 1 ? 'Bild' : 'Bilder'}` },
 *   });
 *   t('save'); t('count', { n: 3 });
 *
 * Textos simples aceitam `{nome}`, preenchido pelas variáveis. O TypeScript exige as mesmas chaves nos três idiomas.
 * O idioma vem das configurações (`settings.language`): `getSettings()` e `onSettingsChanged()` chamam `setLang`.
 */
export type Lang = 'en' | 'pt' | 'de';
export const LANGS: Lang[] = ['en', 'pt', 'de'];
export const LANG_NAMES: Record<Lang, string> = { en: 'English', pt: 'Português (Brasil)', de: 'Deutsch' };
const LOCALES: Record<Lang, string> = { en: 'en-US', pt: 'pt-BR', de: 'de-DE' };

type Vars = Record<string, string | number>;
export type Entry = string | ((v: Vars) => string);

let current: Lang = 'en';
const listeners = new Set<(l: Lang) => void>();

export function setLang(l: unknown): void {
  const next: Lang = LANGS.includes(l as Lang) ? (l as Lang) : 'en';
  if (next === current) return;
  current = next;
  if (typeof document !== 'undefined' && document.documentElement && location.protocol.endsWith('extension:')) {
    document.documentElement.lang = LOCALES[next];
  }
  listeners.forEach((f) => f(next));
}
export const getLang = (): Lang => current;
/** Locale para Intl/toLocaleString (datas e números). */
export const locale = (): string => LOCALES[current];
export function onLangChange(f: (l: Lang) => void): () => void {
  listeners.add(f);
  return () => listeners.delete(f);
}

const fill = (s: string, v?: Vars) => (v ? s.replace(/\{(\w+)\}/g, (m, k) => (k in v ? String(v[k]) : m)) : s);

export function strings<K extends string>(d: { en: Record<K, Entry>; pt: Record<K, Entry>; de: Record<K, Entry> }) {
  return (key: K, vars?: Vars): string => {
    const e = d[current][key] ?? d.en[key];
    return typeof e === 'function' ? e(vars ?? {}) : fill(e, vars);
  };
}

/**
 * Páginas da extensão: troca o texto dos elementos marcados.
 *   data-i18n="chave"            → textContent
 *   data-i18n-attr="title:chave,placeholder:outra" → atributos
 */
export function applyI18n(root: ParentNode, t: (k: any) => string): void {
  root.querySelectorAll<HTMLElement>('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n!); });
  root.querySelectorAll<HTMLElement>('[data-i18n-attr]').forEach((el) => {
    for (const pair of el.dataset.i18nAttr!.split(',')) {
      const [attr, key] = pair.split(':').map((s) => s.trim());
      if (attr && key) el.setAttribute(attr, t(key));
    }
  });
  root.querySelectorAll<HTMLElement>('[data-i18n-html]').forEach((el) => { el.innerHTML = t(el.dataset.i18nHtml!); });
}
