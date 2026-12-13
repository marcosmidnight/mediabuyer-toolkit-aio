import { harvest } from '@/modules/fbads/harvest';

/**
 * Roda no "mundo" da página (MAIN), onde o content script não alcança. Faz duas coisas.
 *
 * 1. LÊ AS RESPOSTAS GRAPHQL do feed, de onde sai o id da Biblioteca de Anúncios sem
 *    abrir popup nenhum. Só o mundo da página enxerga essas respostas: fetch e
 *    XMLHttpRequest do content script são outros objetos. O que é colhido volta por
 *    postMessage. Só lê — não altera resposta nenhuma.
 *
 * 2. Pega o link que o "Copiar link" copia (abaixo).
 *
 * Por que não dá para fazer isso do content script: o Facebook copia com
 * document.execCommand('copy') num campo que não entrega evento `copy` ao documento —
 * auditando o feed, o ouvinte nunca disparou. E content script vive em mundo isolado,
 * onde trocar document.execCommand não muda nada para a página. Então a troca precisa
 * acontecer aqui, e o valor volta por postMessage.
 *
 * Fica desarmado por padrão: só intercepta entre 'fb-grab on' e 'fb-grab off', que
 * modules/fbads/library.ts manda em volta do clique. Fora disso, copiar na página
 * segue normal. E quando intercepta, NÃO repassa a cópia adiante: o valor fica com a
 * extensão e a área de transferência de quem usa continua como estava.
 */
export default defineContentScript({
  matches: ['*://*.facebook.com/*'],
  world: 'MAIN',
  runAt: 'document_start',
  main() {
    /* ---------- id da Biblioteca, direto do payload ---------- */

    const sift = (text: string) => {
      try {
        const hits = harvest(text);
        if (hits.length) window.postMessage({ __aio: 'fb-ads', hits }, location.origin);
      } catch {
        /* payload estranho: não é motivo para atrapalhar a página */
      }
    };

    const isGraph = (url: string) => /\/api\/graphql|graphql/i.test(url);

    const fetch0 = window.fetch;
    window.fetch = async function (...args: Parameters<typeof fetch>) {
      const res = await fetch0.apply(this, args);
      try {
        const input = args[0];
        const url = typeof input === 'string' ? input : input instanceof Request ? input.url : String(input);
        // clone() para não consumir o corpo que o Facebook ainda vai ler.
        if (isGraph(url)) res.clone().text().then(sift).catch(() => {});
      } catch {
        /* idem */
      }
      return res;
    };

    type Tracked = XMLHttpRequest & { __aioUrl?: string };
    const open0 = XMLHttpRequest.prototype.open;
    XMLHttpRequest.prototype.open = function (this: Tracked, method: string, url: string | URL, ...rest: unknown[]) {
      this.__aioUrl = String(url);
      return (open0 as unknown as (...a: unknown[]) => void).call(this, method, url, ...rest);
    };

    const send0 = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.send = function (this: Tracked, body?: Document | XMLHttpRequestBodyInit | null) {
      if (isGraph(this.__aioUrl ?? '')) {
        this.addEventListener('load', () => {
          try {
            if (this.responseType === '' || this.responseType === 'text') sift(this.responseText);
          } catch {
            /* idem */
          }
        });
      }
      return send0.call(this, body);
    };

    /* ---------- link do criativo ---------- */

    let grabbing = false;

    window.addEventListener('message', (e: MessageEvent) => {
      if (e.source !== window) return;
      const d = e.data as { __aio?: string; on?: boolean } | null;
      if (d?.__aio === 'fb-grab') grabbing = !!d.on;
    });

    const give = (text: string) => {
      const clean = text.trim();
      if (!clean) return false;
      window.postMessage({ __aio: 'fb-copied', text: clean }, location.origin);
      return true;
    };

    const exec = document.execCommand.bind(document);
    document.execCommand = function (commandId: string, showUI?: boolean, value?: string): boolean {
      if (grabbing && commandId.toLowerCase() === 'copy') {
        const el = document.activeElement as (HTMLElement & { value?: string }) | null;
        if (give(el?.value || el?.textContent || '')) return true;
      }
      return exec(commandId, showUI, value);
    };

    // Caminho assíncrono, caso o Facebook troque de API.
    const write = navigator.clipboard?.writeText?.bind(navigator.clipboard);
    if (write) {
      navigator.clipboard.writeText = async function (text: string) {
        if (grabbing && give(text)) return;
        return write(text);
      };
    }
  },
});
