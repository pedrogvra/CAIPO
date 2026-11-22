export const LIMITES_POMODORO = {
  tempo_foco: { min: 10, max: 120 },
  tempo_pausa_curta: { min: 5, max: 30 },
  tempo_pausa_longa: { min: 10, max: 60 },
  sessoes_antes_pausa_longa: { min: 1, max: 12 },
} as const;
export const CONFIG_POMODORO_PADRAO = { tempo_foco: 25, tempo_pausa_curta: 5, tempo_pausa_longa: 15, sessoes_antes_pausa_longa: 4 };
export type CampoPomodoro = keyof typeof LIMITES_POMODORO;
export function limitarTempo(campo: CampoPomodoro, valor: number): number {
  const { min, max } = LIMITES_POMODORO[campo];
  return Number.isFinite(valor) ? Math.max(min, Math.min(max, Math.trunc(valor))) : CONFIG_POMODORO_PADRAO[campo];
}
export function normalizarConfig(config: Partial<Record<CampoPomodoro, unknown>>) {
  return Object.fromEntries((Object.keys(LIMITES_POMODORO) as CampoPomodoro[]).map(campo=>[campo, limitarTempo(campo, typeof config[campo]==='number' ? config[campo] : CONFIG_POMODORO_PADRAO[campo])])) as typeof CONFIG_POMODORO_PADRAO;
}
export function validarConfig(config: unknown): config is Partial<Record<CampoPomodoro, number>> {
  if (!config || typeof config !== 'object' || Array.isArray(config)) return false;
  const entries=Object.entries(config);
  return entries.length>0 && entries.every(([campo, valor])=>Object.hasOwn(LIMITES_POMODORO,campo) && typeof valor==='number' && Number.isInteger(valor) && limitarTempo(campo as CampoPomodoro,valor)===valor);
}
export function duracaoSessaoCronograma(sessao: { horario_inicio: string; horario_fim: string }): number {
  const minutos=(hora:string)=>{
    if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(hora))throw new Error('Horário inválido no cronograma.');
    const [h,m]=hora.split(':').map(Number);return h*60+m;
  };
  const duracao=minutos(sessao.horario_fim)-minutos(sessao.horario_inicio);
  if(duracao<=0)throw new Error('Duração inválida no cronograma.');
  return duracao;
}
