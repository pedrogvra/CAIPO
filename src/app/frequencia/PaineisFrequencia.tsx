import Image from 'next/image';
import Link from 'next/link';
import PainelDialogo from '@/components/conta/PainelDialogo';
import controles from '@/components/conta/PainelDialogo.module.css';
import { dataValida } from '@/lib/cronograma-acompanhamento';
import styles from './frequencia.module.css';

export type FrequenciaData = {
  has_history: boolean;
  streak: { current: number; best: number; active: boolean };
  week: Array<{ date: string; label: string; studied: boolean; minutes: number }>;
  stats: { studied_days: number; total_minutes: number; routine_percent: number | null; pomodoros: number };
  previous_week_minutes: number;
  difference_minutes: number;
};

const dataSemanal = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'long', timeZone: 'UTC' });

export function formatarSemana(inicio: string, fim: string) {
  if (!dataValida(inicio) || !dataValida(fim)) return '';
  const primeiro = new Date(`${inicio}T12:00:00Z`);
  const ultimo = new Date(`${fim}T12:00:00Z`);
  if (primeiro.getUTCMonth() === ultimo.getUTCMonth()) {
    return `${primeiro.getUTCDate()} a ${dataSemanal.format(ultimo)}`;
  }
  return `${dataSemanal.format(primeiro)} a ${dataSemanal.format(ultimo)}`;
}

function formatarTempo(minutos: number) {
  if (minutos < 60) return `${minutos} min`;
  const horas = Math.floor(minutos / 60);
  const resto = minutos % 60;
  return resto ? `${horas}h${String(resto).padStart(2, '0')}` : `${horas}h`;
}

function dias(valor: number) {
  return `${valor} ${valor === 1 ? 'dia' : 'dias'}`;
}

type PainelProps = { frequencia: FrequenciaData; fechar: () => void };

export function PainelSequencia({ frequencia, fechar }: PainelProps) {
  const { streak, week } = frequencia;
  const melhor = dias(streak.best);

  if (!streak.active) {
    return (
      <PainelDialogo titulo="Minha sequência" fechar={fechar} className={styles.sequenciaInativaDialogo}>
        <p className={styles.quantidadeDias}>{dias(streak.current)}</p>
        <p className={controles.texto}>Melhor sequência · {melhor}</p>
        <p className={controles.texto}>Conclua uma sessão de foco para {streak.current > 0 ? 'manter sua' : 'iniciar uma nova'} sequência.</p>
        <button className={`${controles.botao} ${controles.principal} ${styles.entendi}`} type="button" onClick={fechar}>Entendi</button>
      </PainelDialogo>
    );
  }

  return (
    <PainelDialogo titulo="Minha sequência" fechar={fechar} className={`${styles.painelEstatistica} ${styles.sequenciaDialogo}`}>
      {week.length > 0 && <p className={controles.texto}>{formatarSemana(week[0].date, week[week.length - 1].date)}</p>}
      <div className={styles.resumoSequencia}>
        <p className={styles.quantidadeDias}>{dias(streak.current)}</p>
        <Image className={styles.caipoSequencia} src="/auth/animations/originals/Caipo piscando.svg" alt="" width={93} height={106} loading="eager" />
      </div>
      <ul className={styles.semanaSequencia} aria-label="Dias estudados nesta semana">
        {week.map(dia => (
          <li key={dia.date} data-estudou={dia.studied}>
            <span aria-label={`${dia.label}: ${dia.studied ? 'estudado' : 'sem estudo registrado'}`}>{dia.label}</span>
          </li>
        ))}
      </ul>
      <p className={`${controles.texto} ${styles.explicacaoSequencia}`}>Um dia entra na sequência após uma sessão completa de foco.</p>
      <div className={styles.melhorSequencia}><strong>Melhor sequência</strong><span>{melhor}</span></div>
      <button className={`${controles.botao} ${controles.secundario} ${styles.voltar}`} type="button" onClick={fechar}>Voltar</button>
    </PainelDialogo>
  );
}

export function PainelEstatisticas({ frequencia, fechar }: PainelProps) {
  const { stats, previous_week_minutes, difference_minutes } = frequencia;
  const temFocoNaSemana = stats.pomodoros > 0 || stats.total_minutes > 0;
  const podeComparar = temFocoNaSemana && previous_week_minutes > 0;
  const maximo = Math.max(1, stats.total_minutes, previous_week_minutes);
  const periodos = podeComparar ? [
    { nome: 'Esta semana até agora', minutos: stats.total_minutes },
    { nome: 'Semana anterior', minutos: previous_week_minutes },
  ] : [{ nome: 'Tempo de estudo nesta semana', minutos: stats.total_minutes }];
  const variacao = difference_minutes === 0 ? 'Mesmo tempo de estudo' : `${difference_minutes > 0 ? '+' : '−'}${formatarTempo(Math.abs(difference_minutes))} nesta semana`;

  return (
    <PainelDialogo titulo="Estatísticas da semana" fechar={fechar} className={`${styles.painelEstatistica}${podeComparar ? '' : ' ' + styles.estatisticasCompactas}`}>
      {temFocoNaSemana ? (
        <>
          {podeComparar && <p className={controles.texto}>Compare seu tempo de estudo com a semana anterior.</p>}
          <div className={styles.comparacao}>
            {periodos.map(({ nome, minutos }) => (
              <div className={styles.periodo} key={nome}>
                <span>{nome}</span><strong>{formatarTempo(minutos)}</strong>
                {podeComparar && <div className={styles.tempoBarra} aria-hidden="true" style={{ width: `${minutos / maximo * 88}%` }} />}
              </div>
            ))}
          </div>
          {podeComparar && <p className={styles.variacao} data-negativa={difference_minutes < 0}>{variacao}</p>}
          <details className={styles.estatisticasExtras}>
            <summary>Detalhes da semana</summary>
            <dl>
              <dt>Dias estudados</dt><dd>{stats.studied_days}</dd>
              {stats.routine_percent !== null && <><dt>Meta de sessões do cronograma</dt><dd>{stats.routine_percent}%</dd></>}
              <dt>Pomodoros realizados</dt><dd>{stats.pomodoros}</dd>
            </dl>
          </details>
        </>
      ) : (
        <p className={`${controles.texto} ${styles.tempoPendente}`}>
          Conclua uma sessão de foco no <Link href="/pomodoro" onClick={fechar}>Pomodoro</Link> para ver suas estatísticas desta semana.
        </p>
      )}
      <button className={`${controles.botao} ${controles.secundario} ${styles.voltar}`} type="button" onClick={fechar}>Voltar</button>
    </PainelDialogo>
  );
}
