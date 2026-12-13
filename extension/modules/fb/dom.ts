/**
 * Leitura do feed do Facebook — a base do aquecimento e do destaque de anúncios.
 *
 * Os seletores saíram de auditoria no DOM real (pt-BR e inglês), não de suposição:
 *  - o botão de curtir é "Reagir com Curtir ao post de <Nome>", nunca "Curtir";
 *  - já reagido vira "Remover Curtir do post de <Nome>";
 *  - os botões NÃO ficam dentro de [role="article"] e [role="feed"] não existe mais,
 *    então o container de um post se acha subindo a árvore a partir do botão.
 */

export const SEL_LIKE = '[role="button"][aria-label^="Reagir com"],[role="button"][aria-label^="React with"]';
/**
 * Post já reagido. "Remover " sozinho NÃO serve: casa com "Remover recomendação",
 * que é outro botão — na auditoria isso inventava 7 posts falsos por tela.
 * A reação varia (Curtir, Amei, Haha…), então o que identifica é o complemento.
 */
export const SEL_REACTED =
  '[role="button"][aria-label^="Remover "][aria-label*=" do post de"],[role="button"][aria-label^="Remove "][aria-label*=" post"],[role="button"][aria-label^="Alterar reação"],[role="button"][aria-label^="Change reaction"]';
/** Qualquer post tem um dos dois — é o que marca uma unidade do feed. */
export const SEL_REACT_ANY = `${SEL_LIKE},${SEL_REACTED}`;
export const SEL_FOLLOW = '[role="button"][aria-label="Seguir"],[role="button"][aria-label="Follow"],[role="button"][aria-label="Curtir Página"],[role="button"][aria-label="Like Page"]';
export interface FeedPost {
  el: HTMLElement;
  /** O botão de curtir, ou null quando o post já foi reagido. */
  like: HTMLElement | null;
}

/** O maior ancestral que ainda contém só este post. */
function unitAround(start: HTMLElement, marker: string): HTMLElement | null {
  let el: HTMLElement | null = start;
  let best: HTMLElement | null = null;
  let bestWidth = 0;
  /**
   * Onde parar de subir. "Só há um botão de reação daqui para dentro" não basta:
   * numa região do feed com um post só, a subida continua até o invólucro da página.
   * Isso já aconteceu — um nó de 5994px foi tomado por post e marcado como orgânico,
   * e como filter e opacity descem para os filhos, apagou o feed inteiro, anúncio junto.
   * Um post tem a largura da coluna e altura de post; passou disso, não é post.
   */
  const maxHeight = Math.max(2000, innerHeight * 2.5);
  /**
   * Mesma ideia na horizontal, para o caso em que o PRIMEIRO nó aceito já é o
   * gigante e a comparação com bestWidth nunca chega a rodar: um post abrindo em
   * diálogo ainda não tem layout, a subida passa da caixa do diálogo e chega no
   * invólucro da página. Em janela estreita o post ocupa quase tudo, então o teto
   * só vale onde há margem para distinguir coluna de página.
   */
  const maxWidth = innerWidth > 900 ? innerWidth * 0.8 : Infinity;

  while (el && el !== document.body) {
    const n = el.querySelectorAll(marker).length;
    if (n > 1) break;
    if (n === 1) {
      const r = el.getBoundingClientRect();
      if (r.height > maxHeight || r.width > maxWidth) break;
      if (best && r.width > bestWidth * 1.6) break;
      if (r.height > 150) {
        best = el;
        bestWidth = r.width;
      }
    }
    el = el.parentElement;
  }
  return best;
}

export function postContainer(reactBtn: HTMLElement): HTMLElement | null {
  return unitAround(reactBtn, SEL_REACT_ANY);
}

/** Todo post visível no feed ou na busca, anúncios inclusive, sem repetir. */
export function collectPosts(): FeedPost[] {
  const seen = new Set<HTMLElement>();
  const out: FeedPost[] = [];

  // Inclui os já reagidos: eles também precisam apagar no destaque de anúncios.
  for (const btn of Array.from(document.querySelectorAll<HTMLElement>(SEL_REACT_ANY))) {
    /**
     * O post aberto em modal NÃO é post do feed. Tratá-lo como tal enfiava a barra
     * dentro do diálogo e marcava o container dele, que é largo demais — a página
     * ficava desbotada e a barra atravessada no topo. O mesmo post continua marcado
     * atrás, no feed, que é onde a barra cabe. Vale também para o aquecimento: nada
     * de clicar em reação dentro de um diálogo.
     */
    if (btn.closest('[role="dialog"]')) continue;
    const el = postContainer(btn);
    if (!el || seen.has(el)) continue;
    seen.add(el);
    out.push({ el, like: btn.matches(SEL_LIKE) ? btn : null });
  }

  return out;
}

export const reacted = (post: HTMLElement): boolean => !!post.querySelector(SEL_REACTED);

/** Texto de um elemento sem quebras nem espaço repetido. */
export const txt = (el: Element | null): string => (el ? (el as HTMLElement).innerText || '' : '').replace(/\s+/g, ' ').trim();

const strip = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

/** O post fala do nicho? Compara sem acento, para "nutrição" casar com "nutricao". */
export function matchesTerms(post: HTMLElement, terms: string[]): boolean {
  if (!terms.length) return true;
  const t = strip(txt(post));
  return terms.some((w) => t.includes(strip(w)));
}

export const onFacebook = (): boolean => /(^|\.)facebook\.com$/.test(location.hostname);
/** O feed e as buscas; a Biblioteca de Anúncios tem interface própria e fica de fora. */
export const onFeedArea = (): boolean => onFacebook() && !location.pathname.startsWith('/ads/library');
