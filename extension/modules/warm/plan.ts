/**
 * Aquecimento de perfil: banco de nichos e o roteiro de passos.
 *
 * A ideia: o algoritmo do Facebook decide quais anúncios mostrar pelo que o perfil
 * consome. Navegando e interagindo com um nicho, o feed passa a servir os anúncios
 * daquele nicho — espionagem nativa, sem depender da Biblioteca de Anúncios.
 */

export type StepKind = 'feed' | 'posts' | 'pages' | 'videos';

export interface WarmStep {
  kind: StepKind;
  term: string;
  url: string;
}

export interface WarmState {
  running: boolean;
  /** Chave do nicho, ou o texto digitado quando é personalizado. */
  niche: string;
  custom: boolean;
  step: number;
  plan: WarmStep[];
  /** Palavras que decidem se vale interagir com um post do feed geral. */
  terms: string[];
  startedAt: number;
}

export interface WarmStats {
  searches: number;
  posts: number;
  reactions: number;
  follows: number;
}

export const WARM_KEY = 'aioWarm';
export const WARM_STATS = 'aioWarmStats';
export const EMPTY_STATS: WarmStats = { searches: 0, posts: 0, reactions: 0, follows: 0 };

export interface Niche {
  /** Chave do texto em modules/warm/i18n.ts. */
  labelKey: string;
  searches: string[];
  pages: string[];
  terms: string[];
}

/**
 * Termos em português: o aquecimento serve ao mercado que o usuário espiona.
 * Para outro idioma, use o campo personalizado da barra.
 */
export const NICHES: Record<string, Niche> = {
  spirituality: {
    labelKey: 'nSpirituality',
    searches: [
      'meditação guiada', 'despertar espiritual', 'lei da atração', 'espiritualidade',
      'chakras e energia', 'mindfulness', 'propósito de vida', 'cura energética',
    ],
    pages: ['meditação', 'espiritualidade', 'yoga', 'despertar', 'consciência'],
    terms: ['meditação', 'espiritual', 'energia', 'chakra', 'universo', 'gratidão', 'alma', 'oração', 'fé'],
  },
  weightLoss: {
    labelKey: 'nWeightLoss',
    searches: [
      'como emagrecer rápido', 'dieta para perder barriga', 'emagrecimento saudável',
      'treino para emagrecer', 'jejum intermitente', 'reeducação alimentar',
      'suplemento para emagrecer', 'antes e depois emagrecimento',
    ],
    pages: ['emagrecimento', 'dieta', 'fitness', 'nutrição', 'vida saudável'],
    terms: ['emagrecer', 'dieta', 'barriga', 'gordura', 'treino', 'magra', 'balança', 'low carb', 'jejum'],
  },
  marketing: {
    labelKey: 'nMarketing',
    searches: [
      'marketing digital', 'como vender online', 'tráfego pago', 'copywriting',
      'funil de vendas', 'infoprodutos', 'lançamento digital', 'facebook ads',
    ],
    pages: ['marketing digital', 'tráfego pago', 'copywriting', 'infoprodutos'],
    terms: ['vendas', 'tráfego', 'copy', 'funil', 'lançamento', 'faturamento', 'escala', 'leads', 'anúncio'],
  },
  relationships: {
    labelKey: 'nRelationships',
    searches: [
      'como reconquistar', 'relacionamento saudável', 'como melhorar o casamento',
      'linguagens do amor', 'dependência emocional', 'como superar término',
      'autoestima no amor', 'terapia de casal',
    ],
    pages: ['relacionamento', 'casamento', 'autoestima', 'psicologia'],
    terms: ['relacionamento', 'amor', 'casal', 'casamento', 'ex', 'término', 'emocional', 'paixão'],
  },
  finance: {
    labelKey: 'nFinance',
    searches: [
      'como investir dinheiro', 'renda extra', 'independência financeira',
      'investimentos para iniciantes', 'como sair das dívidas', 'educação financeira',
      'day trade', 'criptomoedas',
    ],
    pages: ['investimentos', 'finanças', 'educação financeira', 'renda extra'],
    terms: ['dinheiro', 'investir', 'renda', 'lucro', 'dívida', 'patrimônio', 'cripto', 'juros', 'bolsa'],
  },
  health: {
    labelKey: 'nHealth',
    searches: [
      'como dormir melhor', 'ansiedade tratamento natural', 'saúde mental',
      'hábitos saudáveis', 'suplementação', 'longevidade', 'como ter mais energia',
      'dor nas articulações',
    ],
    pages: ['saúde', 'bem-estar', 'saúde mental', 'longevidade'],
    terms: ['saúde', 'ansiedade', 'dormir', 'suplemento', 'natural', 'dor', 'energia', 'imunidade'],
  },
};

export const NICHE_KEYS = Object.keys(NICHES);

const pick = <T>(a: T[]): T => a[Math.floor(Math.random() * a.length)];
const rnd = (a: number, b: number) => Math.floor(Math.random() * (b - a + 1)) + a;

/** Um nicho montado na hora a partir do que a pessoa digitou. */
export function customNiche(text: string): Niche {
  const term = text.trim();
  const words = term.toLowerCase().split(/\s+/).filter((w) => w.length > 2);
  return {
    labelKey: '',
    searches: [term, `${term} dicas`, `${term} para iniciantes`, `como ${term}`, `melhor ${term}`, `${term} resultados`, `curso de ${term}`, `${term} funciona`],
    pages: [term, ...words],
    terms: words.length ? words : [term],
  };
}

function urlFor(kind: StepKind, term: string, i: number): string {
  // O parâmetro pw force uma navegação nova mesmo repetindo o termo.
  if (kind === 'feed') return `https://www.facebook.com/?pw=${i}`;
  const path = kind === 'pages' ? 'pages' : kind === 'videos' ? 'videos' : 'posts';
  return `https://www.facebook.com/search/${path}/?q=${encodeURIComponent(term)}&pw=${i}`;
}

/**
 * Abre e fecha no feed principal — é onde o algoritmo mais lê sinal — com buscas,
 * páginas e vídeos do nicho no meio.
 */
export function buildPlan(n: Niche): WarmStep[] {
  const steps: { kind: StepKind; term: string }[] = [{ kind: 'feed', term: 'feed' }];
  const used = new Set<string>();
  const fresh = (pool: string[]) => {
    for (let i = 0; i < 12; i++) {
      const t = pick(pool);
      if (!used.has(t)) { used.add(t); return t; }
    }
    return pick(pool);
  };

  for (let c = 0; c < rnd(3, 4); c++) {
    steps.push({ kind: 'posts', term: fresh(n.searches) });
    if (Math.random() > 0.35) steps.push({ kind: 'pages', term: pick(n.pages) });
    if (Math.random() > 0.55) steps.push({ kind: 'videos', term: pick(n.searches) });
    if (c === 1) steps.push({ kind: 'feed', term: 'feed' });
  }
  steps.push({ kind: 'feed', term: 'feed' });

  return steps.map((s, i) => ({ ...s, url: urlFor(s.kind, s.term, i) }));
}

/** Palavras que marcam um post do feed geral como do nicho. */
export function planTerms(n: Niche): string[] {
  return [...new Set([...n.terms, ...n.searches.flatMap((s) => s.split(/\s+/)).filter((w) => w.length > 4)])];
}
