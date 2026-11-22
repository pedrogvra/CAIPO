import type { Flashcard } from '@/types/flashcard';

export interface FlashcardEvaluation {
  readonly cartao: Flashcard;
  readonly acertou: boolean;
}

export interface FlashcardStudyState {
  readonly cartoes: readonly Flashcard[];
  readonly indice: number;
  readonly revelado: boolean;
  readonly avaliacoes: readonly FlashcardEvaluation[];
}

export type FlashcardStudyAction =
  | { tipo: 'virar'; id: string; indice: number }
  | { tipo: 'avaliar'; id: string; indice: number; acertou: boolean }
  | { tipo: 'reiniciar'; cartoes: readonly Flashcard[] };

/** Fisher–Yates over a copy; the caller's collection is never reordered. */
export function embaralharCartoes<T>(cartoes: readonly T[], random: () => number = Math.random): T[] {
  const copia = [...cartoes];
  for (let indice = copia.length - 1; indice > 0; indice--) {
    const valor = random();
    const seguro = Number.isFinite(valor) ? Math.min(Math.max(valor, 0), 1 - Number.EPSILON) : 0;
    const outro = Math.floor(seguro * (indice + 1));
    [copia[indice], copia[outro]] = [copia[outro], copia[indice]];
  }
  return copia;
}

/** A round owns its question/answer snapshot, even if the library changes later. */
export function iniciarEstudo(
  cartoes: readonly Flashcard[],
  embaralhar = false,
  random: () => number = Math.random,
): FlashcardStudyState {
  const copia = cartoes.map(cartao => ({ ...cartao }));
  return {
    cartoes: embaralhar ? embaralharCartoes(copia, random) : copia,
    indice: 0,
    revelado: false,
    avaliacoes: [],
  };
}

/** Both position and ID reject a click queued for the preceding card. */
export function reduzirEstudo(state: FlashcardStudyState, action: FlashcardStudyAction): FlashcardStudyState {
  if (action.tipo === 'reiniciar') return iniciarEstudo(action.cartoes);
  const cartao = state.cartoes[state.indice];
  if (!cartao || action.indice !== state.indice || action.id !== cartao.id) return state;
  if (action.tipo === 'virar') return { ...state, revelado: !state.revelado };
  if (!state.revelado) return state;
  return {
    ...state,
    indice: state.indice + 1,
    revelado: false,
    avaliacoes: [...state.avaliacoes, { cartao, acertou: action.acertou }],
  };
}

export function resultadoEstudo(state: FlashcardStudyState) {
  const acertos = state.avaliacoes.filter(avaliacao => avaliacao.acertou).length;
  const errados = state.avaliacoes.filter(avaliacao => !avaliacao.acertou).map(avaliacao => ({ ...avaliacao.cartao }));
  const total = state.cartoes.length;
  return {
    total,
    respondidos: state.avaliacoes.length,
    acertos,
    erros: errados.length,
    pontuacao: total === 0 ? 0 : Math.round(acertos / total * 100),
    errados,
    concluido: state.indice >= total,
  };
}
