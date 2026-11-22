import type { CronogramaCompleto } from './cronograma';
import type { ProgressoEstudo } from '@/lib/cronograma-acompanhamento';
import type { CONFIG_POMODORO_PADRAO } from '@/lib/pomodoro-config';

export type TipoAcompanhamento = 'rotina' | 'diario' | 'semanal';
export type ConfigFoco = typeof CONFIG_POMODORO_PADRAO;
export interface PerguntaAcompanhamento { id:string; texto:string; opcoes:{id:string;texto:string}[] }
export type RespostasAcompanhamento = Record<string,string>;
export interface ContextoAcompanhamento {
  hoje:string; semana:string; agoraMinutos:number;
  cronograma:CronogramaCompleto|null; progresso:ProgressoEstudo[]; pomodoro:ConfigFoco;
}
export type AcaoAcompanhamento =
  | { tipo:'pomodoro'; antes:ConfigFoco; depois:ConfigFoco }
  | { tipo:'encurtar_hoje'; cronograma_id:string; cronograma_atualizado_em:string; data:string;
      sessoes:{sessao_id:string;horario_inicio:string;horario_fim:string;novo_fim:string}[] }
  | { tipo:'adicionar_revisao'; cronograma_id:string; cronograma_atualizado_em:string;
      materia:string; dia_semana:number; horario_inicio:string; horario_fim:string };
export interface SugestaoAcompanhamento { id:string; titulo:string; motivo:string; descricao:string; acao:AcaoAcompanhamento }
export interface RegistroAcompanhamento {
  id:string; usuario_id:string; tipo:TipoAcompanhamento; periodo:string;
  respostas:RespostasAcompanhamento; sugestoes:SugestaoAcompanhamento[]; resumo:string;
  decisoes:Record<string,'aplicada'|'recusada'>; criado_em:string; atualizado_em:string;
}
export interface PainelAcompanhamento {
  hoje:string; semana:string;
  concluiuPomodoroHoje?:boolean;
  semanal:{disponivel:boolean;atrasado:boolean;inicio:string;fim:string};
  perguntas:Record<TipoAcompanhamento,PerguntaAcompanhamento[]>;
  registros:Partial<Record<TipoAcompanhamento,RegistroAcompanhamento>>;
}
