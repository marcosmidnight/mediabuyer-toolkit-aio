/**
 * Faz os pedidos DA EXTENSÃO saírem como celular.
 *
 * Importa para anúncio: a maioria é veiculada em celular, e muito funil responde
 * diferente conforme o User-Agent — redireciona para outro domínio, troca a oferta
 * ou nem abre no desktop. Resolvendo o destino como celular, chega-se na página que
 * o público do anúncio realmente vê.
 *
 * `fetch` não deixa definir User-Agent (é cabeçalho proibido), então a troca vai por
 * uma regra de sessão do declarativeNetRequest, no mesmo molde de modules/video/referer.ts:
 * presa a tabIds [-1], ou seja, só o que a extensão pede. A navegação da pessoa não muda.
 */
import { browser } from 'wxt/browser';

const RULE_ID = 907;

const chromeVersion = () => /Chrome\/(\d+)/.exec(navigator.userAgent)?.[1] ?? '131';

const androidUA = () =>
  `Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${chromeVersion()}.0.0.0 Mobile Safari/537.36`;

/** Vários resolvedores podem rodar juntos: a regra só cai quando o último termina. */
let holders = 0;

async function install(referer?: string) {
  const v = chromeVersion();
  const headers = [
    { header: 'user-agent', operation: 'set', value: androidUA() },
    { header: 'sec-ch-ua-mobile', operation: 'set', value: '?1' },
    { header: 'sec-ch-ua-platform', operation: 'set', value: '"Android"' },
    { header: 'sec-ch-ua', operation: 'set', value: `"Chromium";v="${v}", "Google Chrome";v="${v}", "Not=A?Brand";v="24"` },
  ];
  /**
   * O l.php só redireciona de verdade para quem parece estar CLICANDO no link. Um
   * fetch sai como sec-fetch-mode: cors e dest: empty, que denuncia que não é
   * navegação — e aí o Facebook devolve a tela de aviso em vez do destino. Estes
   * cabeçalhos são proibidos para o fetch, mas a regra do declarativeNetRequest os
   * define, e ela só vale para os pedidos da extensão (tabIds [-1]).
   */
  headers.push(
    { header: 'sec-fetch-mode', operation: 'set', value: 'navigate' },
    { header: 'sec-fetch-dest', operation: 'set', value: 'document' },
    { header: 'sec-fetch-site', operation: 'set', value: 'cross-site' },
    { header: 'upgrade-insecure-requests', operation: 'set', value: '1' },
    {
      header: 'accept',
      operation: 'set',
      value: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
    },
  );
  // Sem origem o redirecionador também desconfia.
  if (referer) headers.push({ header: 'referer', operation: 'set', value: referer });
  await browser.declarativeNetRequest.updateSessionRules({
    removeRuleIds: [RULE_ID],
    addRules: [
      {
        id: RULE_ID,
        priority: 1,
        action: { type: 'modifyHeaders', requestHeaders: headers },
        condition: { tabIds: [-1], resourceTypes: ['xmlhttprequest', 'other'] },
      },
    ] as never,
  });
}

const remove = () => browser.declarativeNetRequest.updateSessionRules({ removeRuleIds: [RULE_ID] }).catch(() => {});

/** Roda `fn` com os pedidos da extensão saindo como Chrome Android. */
export async function asMobile<T>(fn: () => Promise<T>, referer?: string): Promise<T> {
  if (holders++ === 0) await install(referer).catch(() => {});
  try {
    return await fn();
  } finally {
    if (--holders === 0) await remove();
  }
}
