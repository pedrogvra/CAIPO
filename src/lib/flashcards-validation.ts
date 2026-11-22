import type { Flashcard, FlashcardInput } from '@/types/flashcard';

export const FLASHCARD_LIMITS = { pergunta: 200, resposta: 600, materia: 80 } as const;
const LEGACY_LIMITS = { pergunta: 500, resposta: 2000, materia: 80 } as const;
export const FLASHCARDS_PER_ACCOUNT = 50;
export const FLASHCARDS_PER_BATCH = 10;
export const FLASHCARDS_COOLDOWN_SECONDS = 60;
export const MATERIAS_FLASHCARDS = ['Matemática', 'Português', 'História', 'Geografia', 'Física', 'Química', 'Biologia', 'Inglês'] as const;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CONTROL_CHARACTERS = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;

export class FlashcardValidationError extends Error {}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function isFlashcardId(value: unknown): value is string {
  return typeof value === 'string' && UUID.test(value);
}

export function validarFlashcardId(value: unknown): string {
  if (!isFlashcardId(value)) throw new FlashcardValidationError('Selecione um flashcard válido.');
  return value.toLowerCase();
}

function textoValido(value: unknown, campo: keyof FlashcardInput, limites: Readonly<Record<keyof FlashcardInput, number>> = FLASHCARD_LIMITS): value is string {
  return typeof value === 'string' && value.trim().length <= limites[campo]
    && (campo === 'materia' || value.trim().length > 0)
    && !CONTROL_CHARACTERS.test(value)
    && (campo !== 'materia' || !/[\r\n\t]/.test(value));
}

export function validarFlashcardInput(value: unknown, comId = false): FlashcardInput & { id?: string } {
  const permitidos = comId ? ['id', 'pergunta', 'resposta', 'materia'] : ['pergunta', 'resposta', 'materia'];
  if (!isRecord(value) || Object.keys(value).some(campo => !permitidos.includes(campo))) {
    throw new FlashcardValidationError('Os dados do flashcard são inválidos.');
  }
  if (!textoValido(value.pergunta, 'pergunta')) {
    throw new FlashcardValidationError(`Informe uma pergunta de até ${FLASHCARD_LIMITS.pergunta} caracteres.`);
  }
  if (!textoValido(value.resposta, 'resposta')) {
    throw new FlashcardValidationError(`Informe uma resposta de até ${FLASHCARD_LIMITS.resposta} caracteres.`);
  }
  if (!textoValido(value.materia, 'materia')) {
    throw new FlashcardValidationError(`Informe uma matéria de até ${FLASHCARD_LIMITS.materia} caracteres, em uma linha.`);
  }
  return {
    ...(comId ? { id: validarFlashcardId(value.id) } : {}),
    pergunta: value.pergunta.trim(),
    resposta: value.resposta.trim(),
    materia: value.materia.trim(),
  };
}

export function validarFlashcardsLote(value: unknown): FlashcardInput[] {
  if (!isRecord(value) || Object.keys(value).length !== 1 || !Object.hasOwn(value, 'flashcards')
    || !Array.isArray(value.flashcards) || value.flashcards.length < 1 || value.flashcards.length > FLASHCARDS_PER_BATCH) {
    throw new FlashcardValidationError(`Envie entre 1 e ${FLASHCARDS_PER_BATCH} flashcards por vez.`);
  }
  return Array.from(value.flashcards, (item, index) => {
    try {
      const { pergunta, resposta, materia } = validarFlashcardInput(item);
      return { pergunta, resposta, materia };
    } catch (error) {
      if (error instanceof FlashcardValidationError) {
        throw new FlashcardValidationError(`Cartão ${index + 1}: ${error.message}`);
      }
      throw error;
    }
  });
}

function dataValida(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(value) && Number.isFinite(Date.parse(value));
}

/** Checks the public API shape; ownership is checked separately on the server. */
export function isFlashcard(value: unknown): value is Flashcard {
  return isRecord(value) && isFlashcardId(value.id)
    && textoValido(value.pergunta, 'pergunta', LEGACY_LIMITS) && value.pergunta === value.pergunta.trim()
    && textoValido(value.resposta, 'resposta', LEGACY_LIMITS) && value.resposta === value.resposta.trim()
    && textoValido(value.materia, 'materia', LEGACY_LIMITS) && value.materia === value.materia.trim()
    && dataValida(value.created_at) && dataValida(value.updated_at);
}
