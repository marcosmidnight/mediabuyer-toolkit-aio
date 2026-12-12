/**
 * Roda no "mundo" da página (MAIN) para enxergar as respostas que a própria página recebe
 * (Biblioteca de Anúncios, Instagram e TikTok). Só repassa o texto; quem interpreta são
 * adlib.content.ts, instagram.content.ts e tiktok.content.ts.
 */
export default defineContentScript({
  matches: ['*://*.facebook.com/ads/library*', '*://www.instagram.com/*', '*://*.tiktok.com/*'],
  world: 'MAIN',
  runAt: 'document_start',
  main() {
    const post = (text: string) => {
      if (text.includes('ad_archive_id')) window.postMessage({ __aio: 'adlib-response', text }, location.origin);
      else if (text.includes('image_versions2')) window.postMessage({ __aio: 'ig-response', text }, location.origin);
      else if (text.includes('"bitrateInfo"') || text.includes('"playAddr"')) window.postMessage({ __aio: 'tt-response', text }, location.origin);
    };
    const tiktok = /(^|\.)tiktok\.com$/.test(location.hostname);
    const adlib = location.hostname.endsWith('facebook.com') && location.pathname.startsWith('/ads/library');
    const isGraphql = (u: string) =>
      u.includes('/api/graphql') || u.includes('/graphql/query') || u.includes('/ads/library/async') || u.includes('/api/v1/') || (tiktok && u.includes('/api/'));

    const XHR = XMLHttpRequest.prototype;
    const open = XHR.open;
    const send = XHR.send;
    XHR.open = function (this: XMLHttpRequest & { __aioUrl?: string }, ...args: unknown[]) {
      this.__aioUrl = String(args[1]);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      return (open as any).apply(this, args);
    } as typeof XHR.open;
    XHR.send = function (this: XMLHttpRequest & { __aioUrl?: string }, body?: Document | XMLHttpRequestBodyInit | null) {
      if (this.__aioUrl && isGraphql(this.__aioUrl)) {
        // Biblioteca de Anúncios: avisa que há uma busca em andamento (a rolagem automática espera por ela).
        if (adlib) {
          window.postMessage({ __aio: 'adlib-request', phase: 'start' }, location.origin);
          this.addEventListener('loadend', () => window.postMessage({ __aio: 'adlib-request', phase: 'end' }, location.origin));
        }
        this.addEventListener('load', () => {
          try {
            if (this.responseType === '' || this.responseType === 'text') post(this.responseText);
          } catch {
            /* ignora */
          }
        });
      }
      return send.call(this, body);
    };

    const origFetch = window.fetch;
    window.fetch = async function (...args: Parameters<typeof fetch>) {
      let u = '';
      try {
        u = typeof args[0] === 'string' ? args[0] : args[0] instanceof URL ? args[0].href : args[0].url;
      } catch {
        /* ignora */
      }
      const watch = !!u && isGraphql(u);
      if (watch && adlib) window.postMessage({ __aio: 'adlib-request', phase: 'start' }, location.origin);
      try {
        const res = await origFetch.apply(this, args);
        if (watch) res.clone().text().then(post, () => {});
        return res;
      } finally {
        if (watch && adlib) window.postMessage({ __aio: 'adlib-request', phase: 'end' }, location.origin);
      }
    };
  },
});
