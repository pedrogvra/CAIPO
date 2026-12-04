import { NextRequest, NextResponse } from 'next/server';
import { getTokenFromCookie, verifyToken } from '@/lib/auth';
import { supabaseDelete, supabaseInsert, supabaseRpc, supabaseUpdate } from '@/lib/supabase-data';

const endpointPermitido = /^https:\/\/(?:fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|(?:[a-z0-9-]+\.)*push\.apple\.com|(?:[a-z0-9-]+\.)+notify\.windows\.com)\/[^\s]+$/i;

function reply(data: object, status = 200) {
  return NextResponse.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
}

function fusoValido(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 80) return false;
  try {
    new Intl.DateTimeFormat('pt-BR', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

async function usuario(req: NextRequest) {
  const token = getTokenFromCookie(req.headers.get('cookie'));
  return token ? verifyToken(token) : null;
}

export async function GET(req: NextRequest) {
  if (!await usuario(req)) return reply({ error: 'Entre na sua conta.' }, 401);
  try {
    const chave = await supabaseRpc<string | null>('caipo_push_chave_publica', {});
    return typeof chave === 'string' && chave
      ? reply({ chave })
      : reply({ error: 'Os avisos estão temporariamente indisponíveis.' }, 503);
  } catch {
    return reply({ error: 'Os avisos estão temporariamente indisponíveis.' }, 503);
  }
}

async function modificar(req: NextRequest, metodo: 'ativar' | 'desativar' | 'timer' | 'fuso' | 'patch') {
  const origem = req.headers.get('origin');
  if (req.headers.get('sec-fetch-site') === 'cross-site' || (origem && origem !== new URL(req.url).origin)) {
    return reply({ error: 'Solicitação inválida.' }, 403);
  }
  const conta = await usuario(req);
  if (!conta) return reply({ error: 'Entre na sua conta.' }, 401);
  const body = await req.json().catch(() => null);
  const endpoint: unknown = body?.endpoint;
  if (typeof endpoint !== 'string' || endpoint.length > 2048 || !endpointPermitido.test(endpoint)) {
    return reply({ error: 'Este navegador não forneceu um endereço de notificações compatível.' }, 400);
  }
  const acao = metodo === 'patch'
    ? (body !== null && typeof body === 'object' && 'fuso' in body ? 'fuso' : 'timer')
    : metodo;
  try {
    if (acao === 'desativar') {
      await supabaseDelete('caipo_push_dispositivos', { endpoint: `eq.${endpoint}`, usuario_id: `eq.${conta.userId}` });
    } else if (acao === 'ativar') {
      const { auth, p256dh, fuso } = body;
      if (typeof auth !== 'string' || !/^[A-Za-z0-9_-]{22}$/.test(auth)
        || typeof p256dh !== 'string' || !/^B[A-Za-z0-9_-]{86}$/.test(p256dh)
        || !fusoValido(fuso)) {
        return reply({ error: 'A inscrição do navegador é inválida.' }, 400);
      }
      await supabaseInsert('caipo_push_dispositivos', {
        endpoint, usuario_id: conta.userId, auth, p256dh, fuso, foco_em: null, revisao: 0,
      }, { on_conflict: 'endpoint' });
    } else if (acao === 'fuso') {
      const { fuso } = body;
      if (!fusoValido(fuso)) return reply({ error: 'Fuso horário inválido.' }, 400);
      const atualizados = await supabaseUpdate<Array<{ endpoint: string }>>('caipo_push_dispositivos', { fuso }, {
        endpoint: `eq.${endpoint}`, usuario_id: `eq.${conta.userId}`,
      });
      if (!Array.isArray(atualizados) || !atualizados.some(dispositivo => dispositivo.endpoint === endpoint)) {
        return reply({ error: 'Inscrição de notificações não encontrada.' }, 404);
      }
    } else {
      const { focoEm, revisao } = body;
      const agora = Date.now();
      if (!Number.isSafeInteger(revisao) || Math.abs(revisao - agora) > 24 * 3600000
        || (focoEm !== null && (!Number.isSafeInteger(focoEm) || focoEm > agora + 25 * 3600000))) {
        return reply({ error: 'Data do temporizador inválida.' }, 400);
      }
      await supabaseUpdateTimer(conta.userId, endpoint, focoEm, revisao);
    }
    return reply({ success: true });
  } catch {
    return reply({ error: 'Não foi possível atualizar os avisos. Tente novamente.' }, 503);
  }
}

function supabaseUpdateTimer(userId: string, endpoint: string, focoEm: number | null, revisao: number) {
  return supabaseRpc('caipo_push_timer', {
    p_usuario: userId,
    p_endpoint: endpoint,
    p_foco_em: focoEm === null ? null : new Date(focoEm).toISOString(),
    p_revisao: revisao,
  });
}

export function PUT(req: NextRequest) { return modificar(req, 'ativar'); }
export function DELETE(req: NextRequest) { return modificar(req, 'desativar'); }
export function PATCH(req: NextRequest) { return modificar(req, 'patch'); }
