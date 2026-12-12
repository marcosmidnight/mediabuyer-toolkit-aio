/**
 * Anti-redirecionamento (script isolado, janela principal, desde o início da página).
 *
 * Segura TODA saída da página e pergunta na barra antes de seguir:
 * - clique em link (inclusive links de nova aba, Cmd/Ctrl+clique e botão do meio);
 * - envio de formulário;
 * - redirecionamento automático (location.href, location.replace, meta refresh, "voltar" sequestrado).
 * Passam direto: recarregar, voltar/avançar, downloads, âncoras e rotas dentro da mesma página
 * (sites de página única), e os sites liberados.
 *
 * Navegações na mesma aba usam a Navigation API (evento "navigate", cancelável antes de sair).
 * Links de nova aba não passam por ela: são segurados no clique.
 */
import { getSettings, isSiteBlocked, onSettingsChanged, saveSettings, type Settings } from '@/core/settings';

export type RedirectKind = 'link' | 'form' | 'newtab' | 'auto';

export interface RedirectAttempt {
  url: string;
  kind: RedirectKind;
  count: number;
  allow(): void;
  allowSite(): void;
  reject(): void;
}

type NavigateEventLike = Event & {
  destination: { url: string; sameDocument: boolean };
  navigationType: string;
  userInitiated: boolean;
  cancelable: boolean;
  downloadRequest: string | null;
  hashChange: boolean;
  formData: FormData | null;
  sourceElement?: Element | null;
};

export function startRedirectGuard() {
  const nav = (window as unknown as { navigation?: EventTarget }).navigation;
  if (window.top !== window) return;
  let settings: Settings | undefined;
  void getSettings().then((s) => (settings = s));
  onSettingsChanged((s) => (settings = s));
  const enabled = () => (settings ? settings.antiRedirect && !isSiteBlocked(settings, location.hostname, settings.redirectAllowSites) : true);

  let allowOnce: string | null = null;
  let allowNext = false;
  let current: RedirectAttempt | null = null;
  let dockReady = false;
  const announce = () => current && dockReady && document.dispatchEvent(new CustomEvent('aio-redirect', { detail: current }));
  const rememberSite = () => {
    const host = location.hostname.replace(/^www\./, '');
    void saveSettings({ redirectAllowSites: [...(settings?.redirectAllowSites ?? []), host] });
  };

  function hold(url: string, kind: RedirectKind, go: () => void) {
    if (current && current.url === url) {
      current.count++;
      return announce();
    }
    current = {
      url,
      kind,
      count: 1,
      allow() {
        current = null;
        go();
      },
      allowSite() {
        current = null;
        rememberSite();
        go();
      },
      reject() {
        current = null;
      },
    };
    announce();
  }

  // ---------- mesma aba ----------
  nav?.addEventListener('navigate', (ev) => {
    const e = ev as NavigateEventLike;
    if (!enabled() || !e.cancelable) return;
    if (e.destination.sameDocument || e.hashChange || e.downloadRequest != null) return;
    if (e.navigationType === 'reload' || e.navigationType === 'traverse') return;
    const url = e.destination.url;
    if (allowNext || (allowOnce && url === allowOnce)) {
      allowNext = false;
      allowOnce = null;
      return;
    }
    e.preventDefault();

    const form = e.formData ? (e.sourceElement?.closest?.('form') as HTMLFormElement | null) ?? null : null;
    if (e.formData) {
      // Formulário: reenvia o mesmo formulário (mantém os dados do POST).
      return hold(url, 'form', () => {
        allowNext = true;
        if (form?.isConnected) HTMLFormElement.prototype.submit.call(form);
        else location.href = url;
      });
    }
    hold(url, e.userInitiated ? 'link' : 'auto', () => {
      allowOnce = url;
      location.href = url;
    });
  });

  // ---------- nova aba (target=_blank, Cmd/Ctrl/Shift+clique, botão do meio) ----------
  const linkOf = (e: MouseEvent) =>
    e.composedPath().find((n): n is HTMLAnchorElement | HTMLAreaElement => (n instanceof HTMLAnchorElement || n instanceof HTMLAreaElement) && !!n.href);
  const onNewTabClick = (e: MouseEvent) => {
    if (!enabled() || e.defaultPrevented) return;
    const a = linkOf(e);
    if (!a || a.hasAttribute('download')) return;
    let url: URL;
    try {
      url = new URL(a.href);
    } catch {
      return;
    }
    if (!/^https?:$/.test(url.protocol)) return;
    const newTab = e.button === 1 || e.metaKey || e.ctrlKey || e.shiftKey || (a.target && !['_self', '_top', '_parent'].includes(a.target.toLowerCase()));
    if (!newTab) return; // mesma aba: fica com a Navigation API
    e.preventDefault();
    hold(url.href, 'newtab', () => void window.open(url.href, '_blank', 'noopener'));
  };
  window.addEventListener('click', onNewTabClick, true);
  window.addEventListener('auxclick', (e) => e.button === 1 && onNewTabClick(e), true);

  // A barra carrega depois (document_idle): avisa quando estiver pronta para receber o pedido.
  document.addEventListener('aio-dock-ready', () => {
    dockReady = true;
    announce();
  });
}
