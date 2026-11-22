'use client';

import { useState } from 'react';
import CartaoRevisao from '@/components/flashcards/CartaoRevisao';
import { FLASHCARDS_TUTORIAL } from '@/lib/tutorial-exemplos';
import styles from './TutorialExperimento.module.css';

const RITMOS = [
  { id: 'foco', nome: 'Foco', minutos: 25, explicacao: 'Escolha uma tarefa e concentre sua atenção nela até o fim do período.' },
  { id: 'curta', nome: 'Pausa curta', minutos: 5, explicacao: 'Levante, beba água e dê um descanso à atenção antes do próximo foco.' },
  { id: 'longa', nome: 'Pausa longa', minutos: 15, explicacao: 'Um intervalo maior: no padrão do Caipo, ele vem depois de 4 focos concluídos.' },
] as const;

function ExemploPomodoro() {
  const [indice, setIndice] = useState(0);
  const ritmo = RITMOS[indice];
  return <section className={styles.experiment} aria-label="Exemplo do método Pomodoro" data-testid="tutorial-pomodoro-exemplo">
    <p className={styles.caption}>Exemplo do método</p>
    <div className={styles.modes} role="group" aria-label="Explore o foco e os descansos">
      {RITMOS.map((item, i) => <button key={item.id} type="button" aria-pressed={i === indice} onClick={() => setIndice(i)}>{item.nome}</button>)}
    </div>
    <div key={ritmo.id} className={styles.rhythm} role="status" aria-live="polite" aria-atomic="true">
      <div className={styles.duration} aria-label={`${ritmo.minutos} minutos`}><strong>{ritmo.minutos}</strong><span>min</span></div>
      <p>{ritmo.explicacao}</p>
    </div>
    <p className={styles.note}>Só para conhecer: o relógio real não será iniciado.</p>
  </section>;
}

function ExemploFlashcard() {
  const [virado, setVirado] = useState(false);
  const [resultado, setResultado] = useState<'acertei' | 'revisar' | null>(null);
  const { pergunta, resposta } = FLASHCARDS_TUTORIAL[0];
  const reiniciar = () => { setVirado(false);setResultado(null); };
  return <section className={styles.experiment} aria-label="Experimente um flashcard de exemplo" data-testid="tutorial-flashcard-exemplo">
    <p className={styles.caption}>Vamos experimentar? Pense na resposta primeiro.</p>
    <CartaoRevisao exemplo pergunta={pergunta} resposta={resposta}
      virado={virado} onVirar={() => { setVirado(value => !value);setResultado(null); }}
      onAvaliar={acertou => setResultado(acertou ? 'acertei' : 'revisar')} />
    {virado && <div className={styles.review}>
      <p className={styles.reviewPrompt}>Arraste para a esquerda se errou ou para a direita se acertou.</p>
      <div className={styles.reviewActions} role="group" aria-label="Como foi sua resposta ao cartão de exemplo?">
        <button type="button" aria-pressed={resultado === 'revisar'} onClick={() => setResultado('revisar')}>Errei</button>
        <button type="button" aria-pressed={resultado === 'acertei'} onClick={() => setResultado('acertei')}>Acertei</button>
      </div>
    </div>}
    <p className={styles.feedback} role="status" aria-live="polite" aria-atomic="true">{resultado === 'acertei' ? 'Boa! Tentar lembrar antes de conferir é a parte principal. Volte a essa ideia em outra revisão.' : resultado === 'revisar' ? 'Perceber o que falta também é aprender. Retome a explicação e tente responder outra vez depois.' : virado ? 'Você lembrou antes de conferir ou reconheceu depois de ler? Observe essa diferença.' : 'Este cartão é só uma demonstração e não será salvo na sua conta.'}</p>
    {resultado && <button type="button" className={styles.restart} onClick={reiniciar}>Experimentar novamente</button>}
  </section>;
}

export default function TutorialExperimento({ passoId }: { passoId: string }) {
  if (passoId === 'pomodoro-descansos') return <ExemploPomodoro />;
  if (passoId === 'flashcards-memoria') return <ExemploFlashcard />;
  return null;
}
