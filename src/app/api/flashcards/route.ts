import { NextRequest, NextResponse } from 'next/server';
import { getTokenFromCookie, verifyToken } from '@/lib/auth';
import { FlashcardsStorageError, getFlashcardsStorage, type FlashcardsStorage } from '@/lib/flashcards-storage';
import { FLASHCARDS_PER_ACCOUNT, FLASHCARDS_PER_BATCH, FLASHCARDS_COOLDOWN_SECONDS, FlashcardValidationError, isFlashcard, isFlashcardId, isRecord, validarFlashcardId, validarFlashcardInput, validarFlashcardsLote } from '@/lib/flashcards-validation';
import type { Flashcard, FlashcardInput } from '@/types/flashcard';

const CAMPOS = 'id,usuario_id,pergunta,resposta,materia,created_at,updated_at';

function resposta(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
}

function publico(card: Flashcard): Flashcard {
  return { id: card.id, pergunta: card.pergunta, resposta: card.resposta, materia: card.materia, created_at: card.created_at, updated_at: card.updated_at };
}

function cartaoProprio(value: unknown, userId: string): value is Flashcard & { usuario_id: string } {
  return isFlashcard(value) && 'usuario_id' in value && value.usuario_id === userId;
}

async function executar(req: NextRequest, alterar: boolean, acao: (userId: string, storage: FlashcardsStorage) => Promise<NextResponse>) {
  try {
    const token = getTokenFromCookie(req.headers.get('cookie'));
    const payload = token ? await verifyToken(token) : null;
    if (!payload || !isFlashcardId(payload.userId)) return resposta({ error: 'Entre na sua conta para acessar os flashcards.' }, 401);

    if (alterar) {
      const origin = req.headers.get('origin');
      if (req.headers.get('sec-fetch-site') === 'cross-site' || (origin && origin !== new URL(req.url).origin)) {
        return resposta({ error: 'Esta solicitação não é permitida.' }, 403);
      }
      if (req.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
        return resposta({ error: 'Envie os dados do flashcard em formato válido.' }, 415);
      }
    }
    const storage = getFlashcardsStorage();
    if (!storage) return resposta({ error: 'Os flashcards estão temporariamente indisponíveis. Tente novamente mais tarde.' }, 503);
    const userId = payload.userId.toLowerCase();
    const perfil = await storage.request('usuarios', 'GET', { select: 'id', id: `eq.${userId}`, limit: 1 });
    if (!Array.isArray(perfil)) throw new Error('Invalid profile response.');
    if (perfil.length === 0) return resposta({ error: 'Sua sessão expirou. Entre novamente.' }, 401);
    if (perfil.length !== 1 || !isRecord(perfil[0]) || perfil[0].id !== userId) throw new Error('Invalid profile response.');
    return await acao(userId, storage);
  } catch (error) {
    if (error instanceof FlashcardValidationError) return resposta({ error: error.message }, 400);
    if (error instanceof FlashcardsStorageError && error.retryAfter > 0) {
      const result = resposta({ error: `Aguarde ${error.retryAfter} segundos antes de criar novos flashcards.`, aguardeSegundos: error.retryAfter }, 429);
      result.headers.set('Retry-After', String(error.retryAfter));
      return result;
    }
    if (error instanceof FlashcardsStorageError && error.batchExceeded) {
      return resposta({ error: `Crie até ${FLASHCARDS_PER_BATCH} flashcards por envio.` }, 400);
    }
    if (error instanceof FlashcardsStorageError && error.quotaExceeded) {
      return resposta({ error: `Você pode ter até ${FLASHCARDS_PER_ACCOUNT} flashcards. Exclua alguns cartões antes de adicionar novos.`, limite: FLASHCARDS_PER_ACCOUNT }, 409);
    }
    console.error('Flashcards request failed: storage unavailable or invalid response.');
    return resposta({ error: 'Não foi possível acessar seus flashcards. Tente novamente.' }, 502);
  }
}

async function lerCorpo(req: NextRequest): Promise<unknown> {
  try { return await req.json(); } catch { throw new FlashcardValidationError('Os dados do flashcard são inválidos.'); }
}

export async function GET(req: NextRequest) {
  return executar(req, false, async (userId, storage) => {
    const flashcards: Flashcard[] = [];
    let ultimoId = '';
    // Cursor pagination also works when the project's Data API row limit is below 500.
    for (;;) {
      const pagina = await storage.request('flashcards', 'GET', {
        select: CAMPOS, usuario_id: `eq.${userId}`, order: 'id.asc', limit: 500,
        ...(ultimoId ? { id: `gt.${ultimoId}` } : {}),
      });
      if (!Array.isArray(pagina) || pagina.length > 500) throw new Error('Invalid flashcards response.');
      if (pagina.length === 0) break;
      for (const item of pagina) {
        if (!cartaoProprio(item, userId) || item.id <= ultimoId) throw new Error('Invalid flashcard owner or cursor.');
        ultimoId = item.id;
        flashcards.push(publico(item));
      }
    }
    flashcards.sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id.localeCompare(a.id));
    const disponibilidade = await storage.request('flashcards_criacao', 'GET', { select: 'usuario_id,proxima_criacao_em', usuario_id: `eq.${userId}`, limit: 1 });
    if (!Array.isArray(disponibilidade) || disponibilidade.length > 1) throw new Error('Invalid creation availability.');
    const info = disponibilidade[0];
    if (info !== undefined && (!isRecord(info) || info.usuario_id !== userId || typeof info.proxima_criacao_em !== 'string' || !Number.isFinite(Date.parse(info.proxima_criacao_em)))) throw new Error('Invalid creation availability.');
    const aguardeSegundos = info ? Math.min(FLASHCARDS_COOLDOWN_SECONDS, Math.max(0, Math.ceil((Date.parse(info.proxima_criacao_em as string) - Date.now()) / 1000))) : 0;
    return resposta({ flashcards, limite: FLASHCARDS_PER_ACCOUNT, aguardeSegundos });
  });
}

async function salvar(req: NextRequest, editar: boolean) {
  return executar(req, true, async (userId, storage) => {
    const body = await lerCorpo(req);
    if (!editar && isRecord(body) && Object.hasOwn(body, 'flashcards')) {
      const inputs = validarFlashcardsLote(body);
      // A single PostgREST INSERT is one database transaction: a quota or row failure rolls back the entire batch.
      const rows = await storage.request('flashcards', 'POST', { select: CAMPOS }, inputs.map(input => ({ ...input, usuario_id: userId })));
      if (!Array.isArray(rows) || rows.length !== inputs.length) throw new Error('Flashcard batch write was not confirmed.');
      const esperados = new Map<string, number>();
      const chave = (item: FlashcardInput) => JSON.stringify([item.pergunta, item.resposta, item.materia]);
      for (const input of inputs) esperados.set(chave(input), (esperados.get(chave(input)) ?? 0) + 1);
      const ids = new Set<string>();
      const flashcards: Flashcard[] = [];
      for (const row of rows) {
        if (!cartaoProprio(row, userId) || ids.has(row.id)) throw new Error('Invalid flashcard batch response.');
        const key = chave(row);
        const quantidade = esperados.get(key) ?? 0;
        if (quantidade < 1) throw new Error('Flashcard batch content was not confirmed.');
        esperados.set(key, quantidade - 1);
        ids.add(row.id);
        flashcards.push(publico(row));
      }
      return resposta({ flashcards, aguardeSegundos: FLASHCARDS_COOLDOWN_SECONDS }, 201);
    }
    const dados = validarFlashcardInput(body, editar);
    const input: FlashcardInput = { pergunta: dados.pergunta, resposta: dados.resposta, materia: dados.materia };
    const rows = await storage.request('flashcards', editar ? 'PATCH' : 'POST', {
      select: CAMPOS,
      ...(editar ? { id: `eq.${dados.id}`, usuario_id: `eq.${userId}` } : {}),
    }, editar ? { ...input, updated_at: new Date().toISOString() } : { ...input, usuario_id: userId });
    if (!Array.isArray(rows)) throw new Error('Invalid flashcard write response.');
    if (editar && rows.length === 0) return resposta({ error: 'Flashcard não encontrado.' }, 404);
    const card: unknown = rows[0];
    if (rows.length !== 1 || !cartaoProprio(card, userId) || (editar && card.id !== dados.id)
      || card.pergunta !== input.pergunta || card.resposta !== input.resposta || card.materia !== input.materia) {
      throw new Error('Flashcard write was not confirmed.');
    }
    return resposta({ flashcard: publico(card), ...(!editar ? { aguardeSegundos: FLASHCARDS_COOLDOWN_SECONDS } : {}) }, editar ? 200 : 201);
  });
}

export async function POST(req: NextRequest) { return salvar(req, false); }
export async function PATCH(req: NextRequest) { return salvar(req, true); }

export async function DELETE(req: NextRequest) {
  return executar(req, true, async (userId, storage) => {
    const body = await lerCorpo(req);
    if (!isRecord(body) || Object.keys(body).length !== 1 || !Object.hasOwn(body, 'id')) {
      throw new FlashcardValidationError('Selecione o flashcard que deseja excluir.');
    }
    const id = validarFlashcardId(body.id);
    const rows = await storage.request('flashcards', 'DELETE', { select: 'id,usuario_id', id: `eq.${id}`, usuario_id: `eq.${userId}` });
    if (!Array.isArray(rows)) throw new Error('Flashcard deletion was not confirmed.');
    if (rows.length === 0) return resposta({ error: 'Flashcard não encontrado.' }, 404);
    if (rows.length !== 1 || !isRecord(rows[0]) || rows[0].id !== id || rows[0].usuario_id !== userId) {
      throw new Error('Invalid flashcard deletion response.');
    }
    return resposta({ success: true, id });
  });
}
