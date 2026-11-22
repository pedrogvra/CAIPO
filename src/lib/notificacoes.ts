export type ConfirmacaoPendente = 'conta-excluida';

const CHAVE = 'caipo_confirmacao_pendente';
const VALIDADE_MS = 60_000;
const MENSAGENS: Record<ConfirmacaoPendente, string> = {
  'conta-excluida': 'Conta excluída com sucesso!',
};

/** Only a known event is stored; account details and arbitrary messages never persist. */
export function guardarConfirmacaoPendente(evento: ConfirmacaoPendente): void {
  if (typeof window === 'undefined' || !Object.hasOwn(MENSAGENS, evento)) return;
  try {
    window.sessionStorage.setItem(CHAVE, JSON.stringify({ evento, criadoEm: Date.now() }));
  } catch {
    // Browser storage can be unavailable without preventing the completed action.
  }
}

/** A confirmation is consumed once, before parsing or displaying it. */
export function consumirConfirmacaoPendente(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const storage = window.sessionStorage;
    const raw = storage.getItem(CHAVE);
    if (raw === null) return null;
    storage.removeItem(CHAVE);
    const item: unknown = JSON.parse(raw);
    if (typeof item !== 'object' || item === null || Array.isArray(item)) return null;
    const registro = item as Record<string, unknown>;
    if (Object.keys(registro).length !== 2 || typeof registro.evento !== 'string'
      || !Object.hasOwn(MENSAGENS, registro.evento) || typeof registro.criadoEm !== 'number'
      || !Number.isFinite(registro.criadoEm)) return null;
    const idade = Date.now() - registro.criadoEm;
    if (idade < 0 || idade >= VALIDADE_MS) return null;
    return MENSAGENS[registro.evento as ConfirmacaoPendente];
  } catch {
    return null;
  }
}
