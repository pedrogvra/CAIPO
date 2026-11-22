import {
  pgTable,
  text,
  integer,
  boolean,
  timestamp,
  uuid,
  jsonb,
  real,
  serial,
  index,
  uniqueIndex,
  check,
  date,
  primaryKey,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';

// ─── Usuários ─────────────────────────────────────────────────────────────────
export const usuarios = pgTable('usuarios', {
  id: uuid('id').primaryKey().defaultRandom(),
  nome: text('nome').notNull(),
  email: text('email').notNull().unique(),
  senha_hash: text('senha_hash').notNull(),
  foto_url: text('foto_url'),
  serie: text('serie'),
  objetivo: text('objetivo'),
  primeiro_acesso: boolean('primeiro_acesso').default(true),
  tutorial_status: text('tutorial_status').notNull().default('pendente'),
  created_at: timestamp('created_at').defaultNow(),
});

export const questionario_progresso = pgTable('questionario_progresso', {
  id: uuid('id').primaryKey().defaultRandom(),
  usuario_id: uuid('usuario_id').notNull().unique().references(() => usuarios.id, { onDelete: 'cascade' }),
  ultima_pergunta_id: uuid('ultima_pergunta_id'),
  pontuacao_atual: integer('pontuacao_atual').default(0),
  concluido: boolean('concluido').default(false),
  respostas_json: jsonb('respostas_json'),
  updated_at: timestamp('updated_at').defaultNow(),
});

// ─── Cronogramas ──────────────────────────────────────────────────────────────
export const cronogramas = pgTable('cronogramas', {
  id: uuid('id').primaryKey().defaultRandom(),
  usuario_id: uuid('usuario_id').notNull().references(() => usuarios.id, { onDelete: 'cascade' }),
  nome: text('nome').notNull(),
  horario_acordar: text('horario_acordar'),
  horario_dormir: text('horario_dormir'),
  dias_disponiveis: jsonb('dias_disponiveis'), // array of 0-6 (sun-sat)
  periodo_preferido: text('periodo_preferido'), // 'manha'|'tarde'|'noite'
  tempo_max_sem_pausa: integer('tempo_max_sem_pausa').default(50),
  intervalo_entre_sessoes: integer('intervalo_entre_sessoes').notNull().default(15),
  varias_materias_por_dia: boolean('varias_materias_por_dia').default(true),
  created_at: timestamp('created_at').defaultNow(),
  updated_at: timestamp('updated_at').defaultNow(),
}, table => ({
  usuarioAtualizacaoIdx: index('cronogramas_usuario_atualizacao_idx').on(table.usuario_id, table.updated_at.desc()),
}));

export const cronograma_sessoes = pgTable('cronograma_sessoes', {
  id: uuid('id').primaryKey().defaultRandom(),
  usuario_id: uuid('usuario_id').notNull().references(() => usuarios.id, { onDelete: 'cascade' }),
  cronograma_id: uuid('cronograma_id').references(() => cronogramas.id, { onDelete: 'set null' }),
  cronograma_origem_id: uuid('cronograma_origem_id').notNull(),
  materia: text('materia').notNull(),
  dia_semana: integer('dia_semana').notNull(), // 0=Dom ... 6=Sab
  horario_inicio: text('horario_inicio').notNull(),
  horario_fim: text('horario_fim').notNull(),
  tipo: text('tipo').default('estudo'), // 'estudo'|'revisao'|'pausa'
  created_at: timestamp('created_at').defaultNow(),
}, table => ({
  cronogramaIdx: index('cronograma_sessoes_cronograma_idx').on(table.cronograma_id),
  usuarioOrigemIdx: index('cronograma_sessoes_usuario_origem_idx').on(table.usuario_id, table.cronograma_origem_id),
  origemCheck: check('cronograma_sessoes_origem_check', sql`${table.cronograma_id} IS NULL OR ${table.cronograma_id} = ${table.cronograma_origem_id}`),
}));

export const materias = pgTable('materias', {
  id: uuid('id').primaryKey().defaultRandom(),
  usuario_id: uuid('usuario_id').notNull().references(() => usuarios.id, { onDelete: 'cascade' }),
  nome: text('nome').notNull(),
  peso_prioridade: integer('peso_prioridade').default(10), // 5|10|15|20|25
  cor: text('cor').default('#1E55A8'),
  created_at: timestamp('created_at').defaultNow(),
}, table => ({
  usuarioIdx: index('materias_usuario_idx').on(table.usuario_id),
}));

// ─── Flashcards ───────────────────────────────────────────────────────────────
export const flashcards = pgTable('flashcards', {
  id: uuid('id').primaryKey().defaultRandom(),
  usuario_id: uuid('usuario_id').notNull().references(() => usuarios.id, { onDelete: 'cascade' }),
  pergunta: text('pergunta').notNull(),
  resposta: text('resposta').notNull(),
  materia: text('materia').notNull().default(''),
  created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updated_at: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, table => ({
  usuarioIdIdx: index('flashcards_usuario_id_id_idx').on(table.usuario_id, table.id),
  perguntaValida: check('flashcards_pergunta_valida', sql`char_length(${table.pergunta}) BETWEEN 1 AND 500 AND ${table.pergunta} !~ '^[[:space:]]|[[:space:]]$'`),
  respostaValida: check('flashcards_resposta_valida', sql`char_length(${table.resposta}) BETWEEN 1 AND 2000 AND ${table.resposta} !~ '^[[:space:]]|[[:space:]]$'`),
  materiaValida: check('flashcards_materia_valida', sql`char_length(${table.materia}) <= 80 AND ${table.materia} !~ '^[[:space:]]|[[:space:]]$'`),
  textoCompacto: check('flashcards_texto_compacto', sql`char_length(${table.pergunta}) <= 200 AND char_length(${table.resposta}) <= 600`),
}));

// Atualizado somente pelo gatilho de criação; clientes podem consultar sua espera.
export const flashcards_criacao = pgTable('flashcards_criacao', {
  usuario_id: uuid('usuario_id').primaryKey().references(() => usuarios.id, { onDelete: 'cascade' }),
  proxima_criacao_em: timestamp('proxima_criacao_em', { withTimezone: true }).notNull(),
});

// Uma ocorrência de uma sessão semanal; gerenciada pela RPC de acompanhamento.
export const cronograma_progresso = pgTable('cronograma_progresso', {
  usuario_id: uuid('usuario_id').notNull().references(()=>usuarios.id,{onDelete:'cascade'}),
  cronograma_id: uuid('cronograma_id').references(()=>cronogramas.id,{onDelete:'set null'}),
  sessao_id: uuid('sessao_id').notNull().references(()=>cronograma_sessoes.id,{onDelete:'cascade'}),
  data_original: date('data_original').notNull(),
  status: text('status').notNull(),
  data_agendada: date('data_agendada'),
  horario_inicio: text('horario_inicio'),
  horario_fim: text('horario_fim'),
  atualizado_em: timestamp('atualizado_em',{withTimezone:true}).notNull().defaultNow(),
},table=>({
  chave:primaryKey({columns:[table.sessao_id,table.data_original]}),
  cronogramaIdx:index('cronograma_progresso_cronograma_idx').on(table.cronograma_id).where(sql`${table.cronograma_id} IS NOT NULL`),
  datas:index('cronograma_progresso_usuario_datas_idx').on(table.usuario_id,table.cronograma_id,table.data_original),
  agendada:index('cronograma_progresso_agendada_idx').on(table.usuario_id,table.cronograma_id,table.data_agendada).where(sql`${table.data_agendada} IS NOT NULL`),
}));

// ─── Pomodoro ─────────────────────────────────────────────────────────────────
export const pomodoro_sessoes = pgTable(
  'pomodoro_sessoes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    usuario_id: uuid('usuario_id').notNull().references(() => usuarios.id, { onDelete: 'cascade' }),
    materia_id: uuid('materia_id').references(() => materias.id, { onDelete: 'set null' }),
    materia_nome: text('materia_nome'),
    duracao_planejada: integer('duracao_planejada').notNull(), // em minutos
    duracao_real: integer('duracao_real'),
    status: text('status').default('andamento'), // 'concluida'|'interrompida'|'andamento'
    motivo_pausa: text('motivo_pausa'),
    created_at: timestamp('created_at').defaultNow(),
  },
  (table) => ({
    frequenciaUsuarioStatusCreatedIdx: index('pomodoro_sessoes_usuario_status_created_idx')
      .on(table.usuario_id, table.status, table.created_at),
  }),
);

export const pomodoro_config = pgTable('pomodoro_config', {
  id: uuid('id').primaryKey().defaultRandom(),
  usuario_id: uuid('usuario_id').notNull().unique().references(() => usuarios.id, { onDelete: 'cascade' }),
  tempo_foco: integer('tempo_foco').default(25), // minutos
  tempo_pausa_curta: integer('tempo_pausa_curta').default(5),
  tempo_pausa_longa: integer('tempo_pausa_longa').default(15),
  sessoes_antes_pausa_longa: integer('sessoes_antes_pausa_longa').default(4),
  updated_at: timestamp('updated_at').defaultNow(),
});

// ─── Progresso / Ofensiva ─────────────────────────────────────────────────────
export const ofensiva = pgTable('ofensiva', {
  id: uuid('id').primaryKey().defaultRandom(),
  usuario_id: uuid('usuario_id').notNull().references(() => usuarios.id, { onDelete: 'cascade' }),
  data: text('data').notNull(), // YYYY-MM-DD
  estudou: boolean('estudou').default(false),
  streak_atual: integer('streak_atual').default(0),
  maior_streak: integer('maior_streak').default(0),
  created_at: timestamp('created_at').defaultNow(),
});

export const historico_diario = pgTable('historico_diario', {
  id: uuid('id').primaryKey().defaultRandom(),
  usuario_id: uuid('usuario_id').notNull().references(() => usuarios.id, { onDelete: 'cascade' }),
  data: text('data').notNull(), // YYYY-MM-DD
  humor: text('humor'), // 'bem'|'mais_ou_menos'|'mal'
  tempo_total: integer('tempo_total').default(0), // minutos
  sessoes_concluidas: integer('sessoes_concluidas').default(0),
  sessoes_interrompidas: integer('sessoes_interrompidas').default(0),
  created_at: timestamp('created_at').defaultNow(),
});

export const conversas_caipo = pgTable('conversas_caipo', {
  id: uuid('id').primaryKey().defaultRandom(),
  usuario_id: uuid('usuario_id').notNull().references(() => usuarios.id, { onDelete: 'cascade' }),
  mensagem_caipo: text('mensagem_caipo').notNull(),
  resposta_usuario: text('resposta_usuario'),
  contexto: text('contexto'),
  created_at: timestamp('created_at').defaultNow(),
  updated_at: timestamp('updated_at').defaultNow(),
});

export const frequencia_perguntas = pgTable('frequencia_perguntas', {
  id: serial('id').primaryKey(),
  categoria: text('categoria').notNull(),
  pilar_id: integer('pilar_id').notNull(),
  pergunta: text('pergunta').notNull(),
  opcoes: jsonb('opcoes').notNull(),
  respostas_caipo: jsonb('respostas_caipo').notNull(),
});

export const frequencia_historico = pgTable('frequencia_historico', {
  id: uuid('id').primaryKey().defaultRandom(),
  usuario_id: uuid('usuario_id').notNull().references(() => usuarios.id, { onDelete: 'cascade' }),
  pergunta_id: integer('pergunta_id').notNull(),
  opcao_indice: integer('opcao_indice').notNull(),
  resposta_usuario: text('resposta_usuario').notNull(),
  data: text('data').notNull(),
  created_at: timestamp('created_at').defaultNow(),
});

export const frequencia_perguntas_usadas = pgTable(
  'frequencia_perguntas_usadas',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    usuario_id: uuid('usuario_id').notNull().references(() => usuarios.id, { onDelete: 'cascade' }),
    pergunta_id: integer('pergunta_id').notNull(),
    created_at: timestamp('created_at').defaultNow(),
  },
  (table) => ({
    usuarioPerguntaUnique: uniqueIndex('frequencia_perguntas_usadas_usuario_pergunta_unique').on(
      table.usuario_id,
      table.pergunta_id,
    ),
  }),
);

// Closed periodic questionnaires and server-generated suggestions, applied only after consent.
export const caipo_acompanhamentos = pgTable('caipo_acompanhamentos', {
  id: uuid('id').primaryKey().defaultRandom(),
  usuario_id: uuid('usuario_id').notNull().references(() => usuarios.id, { onDelete: 'cascade' }),
  tipo: text('tipo').notNull(),
  periodo: date('periodo').notNull(),
  respostas: jsonb('respostas').notNull(),
  sugestoes: jsonb('sugestoes').notNull(),
  resumo: text('resumo').notNull(),
  decisoes: jsonb('decisoes').notNull().default({}),
  criado_em: timestamp('criado_em', { withTimezone: true }).notNull().defaultNow(),
  atualizado_em: timestamp('atualizado_em', { withTimezone: true }).notNull().defaultNow(),
}, table => ({
  periodoUnico: uniqueIndex('caipo_acompanhamentos_usuario_tipo_periodo_key').on(table.usuario_id, table.tipo, table.periodo),
  periodoUsuario: index('caipo_acompanhamentos_usuario_periodo_idx').on(table.usuario_id, table.periodo),
  tipoValido: check('caipo_acompanhamentos_tipo_check', sql`${table.tipo} IN ('rotina','diario','semanal')`),
  respostasValidas: check('caipo_acompanhamentos_respostas_check', sql`jsonb_typeof(${table.respostas})='object'`),
  sugestoesValidas: check('caipo_acompanhamentos_sugestoes_check', sql`jsonb_typeof(${table.sugestoes})='array' AND jsonb_array_length(${table.sugestoes})<=3`),
  resumoValido: check('caipo_acompanhamentos_resumo_check', sql`char_length(${table.resumo}) BETWEEN 1 AND 4000`),
  decisoesValidas: check('caipo_acompanhamentos_decisoes_check', sql`jsonb_typeof(${table.decisoes})='object'`),
}));
