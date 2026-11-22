import type { PainelAcompanhamento, TipoAcompanhamento } from '@/types/acompanhamento-caipo';
import { dataValida } from '@/lib/cronograma-acompanhamento';
import { inicioSemana, janelaAcompanhamento } from '@/lib/caipo-acompanhamento-periodos';
import variacoes from '../../supabase/functions/caipo-push/variacoes.json';

export const INTERVALO_CONVITES = 20 * 60 * 1000;
export const MAX_CONVITES_DIA = 2;
export const INTERVALO_SEMANAL_DIAS = 2;
const tipos: TipoAcompanhamento[] = ['rotina', 'diario', 'semanal'];
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const chave = (usuarioId: string) => `caipo:convites:v1:${usuarioId.toLowerCase()}`;
export interface EstadoConvites {
  versao: 2; usuarioId: string; dia: string; exibidos: TipoAcompanhamento[]; ultimoEm: number;
  semanal: { periodo: string; ultimoDia: string; proximoDia: string } | null;
}
export type MotivoConvite = 'entrada' | 'foco' | 'fim_dia';
export const novoEstadoConvites = (usuarioId: string, dia: string): EstadoConvites => ({ versao: 2, usuarioId, dia, exibidos: [], ultimoEm: 0, semanal: null });
const somarDias = (dia: string, dias: number): string => new Date(Date.parse(`${dia}T12:00:00Z`) + dias * 86_400_000).toISOString().slice(0, 10);

/** Three spaced days, varied by account and week, without rerolling on reload. */
export function diasConvitesDaSemana(usuarioId: string, dia: string): string[] {
  const inicio = inicioSemana(dia);
  let hash = 2166136261;
  for (const letra of usuarioId.toLowerCase()) hash = Math.imul(hash ^ letra.charCodeAt(0), 16777619) >>> 0;
  const semana = Math.floor(Date.parse(`${inicio}T12:00:00Z`) / (7 * 86_400_000));
  const deslocamento = (hash % 7 + semana % 7 + 7) % 7;
  return [0, 2, 4].map(passo => somarDias(inicio, (deslocamento + passo) % 7)).sort();
}

/** Keep the weekly reminder and the global interval across calendar rollover. */
export function atualizarDiaConvites(estado: EstadoConvites, dia: string): EstadoConvites {
  return estado.dia === dia ? estado : { ...estado, dia, exibidos: [] };
}

/** One small record per account. Only invitation preferences live in the browser. */
export function lerConvites(usuarioId: string, dia: string, storage: Pick<Storage, 'getItem'> | null, agora = Date.now()): EstadoConvites {
  const vazio = novoEstadoConvites(usuarioId, dia);
  if (!uuid.test(usuarioId)) return vazio;
  try {
    const raw = storage?.getItem(chave(usuarioId));
    if (!raw || raw.length > 1200) return vazio;
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== 'object') return vazio;
    const e = value as Omit<EstadoConvites, 'versao'> & { versao: number };
    if (![1, 2].includes(e.versao) || e.usuarioId !== usuarioId || !dataValida(e.dia) || e.dia > dia
      || !Array.isArray(e.exibidos) || e.exibidos.length > MAX_CONVITES_DIA || new Set(e.exibidos).size !== e.exibidos.length
      || !e.exibidos.every(t => tipos.includes(t)) || !Number.isFinite(e.ultimoEm) || e.ultimoEm < 0 || e.ultimoEm > agora + 60_000) return vazio;
    let semanal = e.semanal;
    if (e.versao === 1) {
      semanal = e.exibidos.includes('semanal') ? { periodo: janelaAcompanhamento(e.dia).semana, ultimoDia: e.dia, proximoDia: somarDias(e.dia, INTERVALO_SEMANAL_DIAS) } : null;
    } else if (semanal !== null && (!semanal || typeof semanal !== 'object'
      || !dataValida(semanal.periodo) || inicioSemana(semanal.periodo) !== semanal.periodo
      || !dataValida(semanal.ultimoDia) || semanal.ultimoDia > e.dia || semanal.periodo > semanal.ultimoDia
      || semanal.proximoDia !== somarDias(semanal.ultimoDia, INTERVALO_SEMANAL_DIAS))) return vazio;
    return atualizarDiaConvites({ versao: 2, usuarioId, dia: e.dia, exibidos: e.exibidos, ultimoEm: e.ultimoEm, semanal }, dia);
  } catch { return vazio; }
}

export function registrarConvite(estado: EstadoConvites, tipo: TipoAcompanhamento, agora = Date.now(), periodoSemanal?: string): EstadoConvites {
  if (estado.exibidos.includes(tipo) || estado.exibidos.length >= MAX_CONVITES_DIA) return estado;
  return { ...estado, exibidos: [...estado.exibidos, tipo], ultimoEm: agora,
    semanal: tipo === 'semanal' ? { periodo: periodoSemanal ?? janelaAcompanhamento(estado.dia).semana, ultimoDia: estado.dia, proximoDia: somarDias(estado.dia, INTERVALO_SEMANAL_DIAS) } : estado.semanal };
}

export function salvarConvites(estado: EstadoConvites, storage: Pick<Storage, 'setItem'> | null): void {
  if (!uuid.test(estado.usuarioId)) return;
  try { storage?.setItem(chave(estado.usuarioId), JSON.stringify(estado)); } catch { /* Memory fallback in the controller keeps invitations quiet. */ }
}

export function escolherConvite(painel: PainelAcompanhamento, estado: EstadoConvites, motivo: MotivoConvite, hora: number, agora = Date.now()): TipoAcompanhamento | null {
  if (estado.dia !== painel.hoje || estado.exibidos.length >= MAX_CONVITES_DIA
    || estado.ultimoEm > 0 && agora - estado.ultimoEm < INTERVALO_CONVITES) return null;
  const candidatos: TipoAcompanhamento[] = motivo !== 'entrada' ? ['diario']
    : [...(painel.semanal.disponivel ? ['semanal' as const] : []), ...(hora >= 18 ? ['diario' as const] : []), 'rotina'];
  const diaSelecionado = diasConvitesDaSemana(estado.usuarioId, painel.hoje).includes(painel.hoje);
  return candidatos.find(tipo => !painel.registros[tipo] && !estado.exibidos.includes(tipo)
    && (tipo !== 'diario' || painel.concluiuPomodoroHoje === true)
    && (tipo === 'semanal' ? !estado.semanal || painel.hoje >= estado.semanal.proximoDia : diaSelecionado)) ?? null;
}

export function textoConvite(tipo: TipoAcompanhamento, atrasado: boolean): { titulo: string; descricao: string } {
  const tema = tipo === 'semanal' && atrasado ? 'convite_semanal_atrasado' : `convite_${tipo}` as const;
  const { titulo, mensagem } = variacoes[tema][0];
  return { titulo, descricao: mensagem };
}
