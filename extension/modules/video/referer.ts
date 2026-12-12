/**
 * Alguns CDNs só entregam o vídeo se o pedido "vier" da página (cabeçalhos Referer/Origin).
 * Enquanto um download roda, uma regra temporária põe esses cabeçalhos nos pedidos
 * feitos PELA EXTENSÃO (tabId -1) aos domínios do vídeo. Nada muda na navegação normal.
 */
import { browser } from 'wxt/browser';

/** Próximo ID livre: as regras de sessão sobrevivem ao reinício do background. */
let idQueue: Promise<number> = Promise.resolve(0);
function nextRuleId(): Promise<number> {
  idQueue = idQueue.then(async (last) => {
    const existing = await browser.declarativeNetRequest.getSessionRules();
    return Math.max(last, 1000, ...existing.map((r) => r.id)) + 1;
  });
  return idQueue;
}

/** a.b.cdn.example.com.br -> example.com.br ; video.fbcdn.net -> fbcdn.net */
export function baseDomain(host: string): string {
  const parts = host.split('.');
  if (parts.length <= 2 || /^\d+$/.test(parts[parts.length - 1])) return host;
  const twoLevelTld = /^(com|net|org|gov|edu|co|ac)$/.test(parts[parts.length - 2]) && parts[parts.length - 1].length === 2;
  return parts.slice(twoLevelTld ? -3 : -2).join('.');
}

export async function addRefererRule(pageUrl: string | undefined, mediaUrls: string[]): Promise<number | undefined> {
  if (!pageUrl || !/^https?:/.test(pageUrl)) return undefined;
  const domains = [...new Set(mediaUrls.flatMap((u) => {
    try {
      return [baseDomain(new URL(u).hostname)];
    } catch {
      return [];
    }
  }))];
  if (!domains.length) return undefined;
  const id = await nextRuleId();
  const origin = new URL(pageUrl).origin;
  await browser.declarativeNetRequest.updateSessionRules({
    addRules: [
      {
        id,
        priority: 1,
        action: {
          type: 'modifyHeaders',
          requestHeaders: [
            { header: 'referer', operation: 'set', value: pageUrl },
            { header: 'origin', operation: 'set', value: origin },
          ],
        },
        condition: {
          tabIds: [-1],
          requestDomains: domains,
          resourceTypes: ['xmlhttprequest', 'media', 'other'],
        },
      },
    ] as never,
  });
  return id;
}

export async function removeRefererRule(id: number | undefined) {
  if (id == null) return;
  await browser.declarativeNetRequest.updateSessionRules({ removeRuleIds: [id] }).catch(() => {});
}
