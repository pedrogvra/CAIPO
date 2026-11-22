import type { ContextoConversa } from '@/services/caipo/conversa';

export interface MensagemConversa { id: string; autor: 'caipo' | 'usuario'; texto: string; criadoEm?: string }
export interface EstadoConversa {
  versao: 1;
  usuarioId: string;
  data: string;
  contexto: ContextoConversa;
  perguntaId: string;
  mensagens: MensagemConversa[];
  atualizadoEm: string;
}

export const MAX_MENSAGENS_CONVERSA = 80;
export const MAX_TEXTO_CONVERSA = 1500;
export const MAX_BYTES_CONVERSA = 250 * 1024;
const VALIDADE_MS = 30 * 24 * 60 * 60 * 1000;
const PREFIXO = 'caipo:conversa:v1:';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const IDENTIFICADOR = /^[a-zA-Z0-9][a-zA-Z0-9:._/-]{0,119}$/;
const CONTROLES = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;

function registro(value: unknown, campos: readonly string[]): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && Object.getPrototypeOf(value) === Object.prototype
    && Object.keys(value).length === campos.length && campos.every(campo => Object.hasOwn(value, campo));
}
function texto(value: unknown, max: number): value is string {
  return typeof value === 'string' && value.length <= max && value.trim().length > 0 && !CONTROLES.test(value);
}
function dataValida(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
    && Number.isFinite(Date.parse(`${value}T12:00:00Z`))
    && new Date(`${value}T12:00:00Z`).toISOString().slice(0, 10) === value;
}
function lista(value: unknown): value is string[] {
  return Array.isArray(value) && value.length <= 80 && value.every(item => texto(item, 120) && !/[\r\n\t]/.test(item));
}
function contextoValido(value: unknown): value is ContextoConversa {
  return registro(value, ['data', 'nome', 'possuiCronograma', 'materias', 'concluidas', 'diaDescanso'])
    && dataValida(value.data) && texto(value.nome, 100) && !/[\r\n\t]/.test(value.nome)
    && typeof value.possuiCronograma === 'boolean' && typeof value.diaDescanso === 'boolean'
    && lista(value.materias) && lista(value.concluidas);
}
function mensagemValida(value: unknown): value is MensagemConversa {
  const campos = value && typeof value === 'object' && Object.hasOwn(value, 'criadoEm')
    ? ['id', 'autor', 'texto', 'criadoEm'] : ['id', 'autor', 'texto'];
  return registro(value, campos) && typeof value.id === 'string' && IDENTIFICADOR.test(value.id)
    && (!Object.hasOwn(value, 'criadoEm') || typeof value.criadoEm === 'string' && Number.isFinite(Date.parse(value.criadoEm)) && new Date(value.criadoEm).toISOString() === value.criadoEm)
    && (value.autor === 'caipo' || value.autor === 'usuario') && texto(value.texto, MAX_TEXTO_CONVERSA);
}
function estadoValido(value: unknown, usuarioId: string): value is EstadoConversa {
  if (!registro(value, ['versao', 'usuarioId', 'data', 'contexto', 'perguntaId', 'mensagens', 'atualizadoEm'])
    || value.versao !== 1 || value.usuarioId !== usuarioId || !dataValida(value.data)
    || !contextoValido(value.contexto) || value.contexto.data !== value.data
    || typeof value.perguntaId !== 'string' || !IDENTIFICADOR.test(value.perguntaId)
    || !Array.isArray(value.mensagens) || value.mensagens.length === 0 || value.mensagens.length > 2000
    || !value.mensagens.every(mensagemValida)
    || new Set(value.mensagens.map(item => item.id)).size !== value.mensagens.length
    || typeof value.atualizadoEm !== 'string') return false;
  const timestamp = Date.parse(value.atualizadoEm);
  if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString() !== value.atualizadoEm) return false;
  const idade = Date.now() - timestamp;
  return idade >= -5 * 60 * 1000 && idade < VALIDADE_MS;
}
function chave(usuarioId: string): string | null {
  return typeof usuarioId === 'string' && UUID.test(usuarioId) ? PREFIXO + usuarioId.toLowerCase() : null;
}
function armazenamento(storage?: Storage): Storage | null {
  if (storage) return storage;
  if (typeof window === 'undefined') return null;
  return window.localStorage;
}
function bytes(raw: string): number { return new TextEncoder().encode(raw).byteLength; }

/** One bounded record per account, independent of the server and other signed-in accounts. */
export function salvarConversa(estado: EstadoConversa, storage?: Storage): boolean {
  try {
    const key = chave(estado?.usuarioId);
    if (!key || !estadoValido(estado, estado.usuarioId)) return false;
    const target = armazenamento(storage);
    if (!target) return false;
    const mensagens = estado.mensagens.slice(-MAX_MENSAGENS_CONVERSA);
    // Keep the beginning readable when the oldest user answer falls outside the retained window.
    while (mensagens.length > 1 && mensagens[0].autor !== 'caipo') mensagens.shift();
    let raw = JSON.stringify({ ...estado, mensagens });
    while (bytes(raw) > MAX_BYTES_CONVERSA && mensagens.length > 1) {
      mensagens.shift();
      while (mensagens.length > 1 && mensagens[0].autor !== 'caipo') mensagens.shift();
      raw = JSON.stringify({ ...estado, mensagens });
    }
    if (bytes(raw) > MAX_BYTES_CONVERSA) return false;
    target.setItem(key, raw);
    return true;
  } catch {
    return false;
  }
}

export function lerConversa(usuarioId: string, storage?: Storage): EstadoConversa | null {
  try {
    const key = chave(usuarioId);
    if (!key) return null;
    const target = armazenamento(storage);
    if (!target) return null;
    const raw = target.getItem(key);
    if (raw === null) return null;
    // A character is at least one UTF-8 byte; reject oversized text before parsing it.
    if (raw.length > MAX_BYTES_CONVERSA || bytes(raw) > MAX_BYTES_CONVERSA) {
      target.removeItem(key);
      return null;
    }
    let estado: unknown;
    try { estado = JSON.parse(raw); } catch {
      target.removeItem(key);
      return null;
    }
    if (!estadoValido(estado, usuarioId)) {
      target.removeItem(key);
      return null;
    }
    if (estado.mensagens.length > MAX_MENSAGENS_CONVERSA) {
      const mensagens = estado.mensagens.slice(-MAX_MENSAGENS_CONVERSA);
      while (mensagens.length > 1 && mensagens[0].autor !== 'caipo') mensagens.shift();
      estado = { ...estado, mensagens };
      salvarConversa(estado as EstadoConversa, target);
    }
    return estado as EstadoConversa;
  } catch {
    return null;
  }
}

export function limparConversa(usuarioId: string, storage?: Storage): boolean {
  try {
    const key = chave(usuarioId);
    if (!key) return false;
    const target = armazenamento(storage);
    if (!target) return false;
    target.removeItem(key);
    return true;
  } catch {
    return false;
  }
}
