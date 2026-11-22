import { NextRequest, NextResponse } from 'next/server';
import { db, isDatabaseConfigured } from '@/db';
import { pomodoro_config } from '@/db/schema';
import { verifyToken, getTokenFromCookie } from '@/lib/auth';
import { questionarioConcluido } from '@/lib/questionario-access';
import { eq } from 'drizzle-orm';
import { normalizarConfig, validarConfig } from '@/lib/pomodoro-config';
import { getAcompanhamentoStorage } from '@/lib/cronograma-acompanhamento-storage';
import { supabaseInsert, supabaseUpdate } from '@/lib/supabase-data';

function lerConfig(value: unknown, userId: string) {
  if (!Array.isArray(value) || value.length > 1) throw new Error('Configuração inválida.');
  if (!value.length) return normalizarConfig({});
  const row=value[0];
  if(!row||typeof row!=='object'||row.usuario_id!==userId)throw new Error('Configuração inválida.');
  return normalizarConfig(row);
}

export async function GET(req: NextRequest) {
  try {
    const token = getTokenFromCookie(req.headers.get('cookie'));
    if (!token) return NextResponse.json({ error: 'Não autenticado.' }, { status: 401 });
    const payload = await verifyToken(token);
    if (!payload) return NextResponse.json({ error: 'Token inválido.' }, { status: 401 });
    if (!await questionarioConcluido(payload.userId)) {
      return NextResponse.json({ error: 'Conclua o questionário para acessar o Pomodoro.', questionario_pendente: true }, { status: 403 });
    }

    const request=getAcompanhamentoStorage();
    if(request){
      const rows=await request('pomodoro_config',{select:'*',usuario_id:`eq.${payload.userId}`,limit:1});
      return NextResponse.json({config:lerConfig(rows,payload.userId)},{headers:{'Cache-Control':'no-store'}});
    }
    if (!isDatabaseConfigured || !db) {
      return NextResponse.json({ config: { tempo_foco: 25, tempo_pausa_curta: 5, tempo_pausa_longa: 15, sessoes_antes_pausa_longa: 4 } });
    }

    const [config] = await db.select().from(pomodoro_config).where(eq(pomodoro_config.usuario_id, payload.userId)).limit(1);
    if (!config) {
      return NextResponse.json({ config: { tempo_foco: 25, tempo_pausa_curta: 5, tempo_pausa_longa: 15, sessoes_antes_pausa_longa: 4 } });
    }
    return NextResponse.json({ config: normalizarConfig(config) });
  } catch (err) {
    console.error('Pomodoro config GET error:', err);
    return NextResponse.json({ error: 'Erro interno.' }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const token = getTokenFromCookie(req.headers.get('cookie'));
    if (!token) return NextResponse.json({ error: 'Não autenticado.' }, { status: 401 });
    const payload = await verifyToken(token);
    if (!payload) return NextResponse.json({ error: 'Token inválido.' }, { status: 401 });
    if (!await questionarioConcluido(payload.userId)) {
      return NextResponse.json({ error: 'Conclua o questionário para acessar o Pomodoro.', questionario_pendente: true }, { status: 403 });
    }

    if(req.headers.get('sec-fetch-site')==='cross-site'||(req.headers.get('origin')&&req.headers.get('origin')!==new URL(req.url).origin))return NextResponse.json({error:'Solicitação não permitida.'},{status:403});
    if(req.headers.get('content-type')?.split(';')[0].trim()!=='application/json')return NextResponse.json({error:'Envie dados válidos.'},{status:415});

    const body:unknown = await req.json().catch(()=>null);
    if(!validarConfig(body))return NextResponse.json({error:'Use minutos inteiros: foco de 10 a 120, descanso de 5 a 30, descanso longo de 10 a 60 e de 1 a 12 sessões por ciclo.'},{status:400});
    const request=getAcompanhamentoStorage();
    if(request){
      const rows=await request('pomodoro_config',{select:'*',usuario_id:`eq.${payload.userId}`,limit:1});
      lerConfig(rows,payload.userId);
      const fields={...body,updated_at:new Date().toISOString()};
      const atualizar=()=>supabaseUpdate<unknown>('pomodoro_config',fields,{usuario_id:`eq.${payload.userId}`,select:'*'});
      let saved:unknown;
      if((rows as unknown[]).length)saved=await atualizar();
      else{
        try{saved=await supabaseInsert<unknown>('pomodoro_config',{usuario_id:payload.userId,...normalizarConfig({}),...fields},{select:'*'});}
        catch(error){if(!(error instanceof Error)||!error.message.includes('23505'))throw error;saved=await atualizar();}
      }
      const config=lerConfig(saved,payload.userId);
      if(!Array.isArray(saved)||saved.length!==1||Object.entries(body).some(([field,value])=>config[field as keyof typeof config]!==value))throw new Error('Configuração não confirmada.');
      return NextResponse.json({success:true,config});
    }
    if (!isDatabaseConfigured || !db) {
      return NextResponse.json({ error:'Não foi possível salvar a configuração porque o banco de dados não está configurado.' },{status:503});
    }

    const existing = await db.select().from(pomodoro_config).where(eq(pomodoro_config.usuario_id, payload.userId)).limit(1);

    if (existing.length === 0) {
      await db.insert(pomodoro_config).values({ usuario_id: payload.userId, ...body });
    } else {
      await db.update(pomodoro_config).set(body).where(eq(pomodoro_config.usuario_id, payload.userId));
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error('Pomodoro config PATCH error:', err);
    return NextResponse.json({ error: 'Erro interno.' }, { status: 500 });
  }
}
