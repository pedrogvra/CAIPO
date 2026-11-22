'use client';

import { useEffect, useRef } from 'react';
import CaipoTutorialMascot from './CaipoTutorialMascot';
import styles from './TutorialIntro.module.css';

export default function TutorialIntro({ verEtapas, sair }: { verEtapas: () => void; sair: () => void }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus({ preventScroll: true }), []);

  return (
    <section className={styles.page} aria-labelledby="tutorial-intro-title">
      <header>
        <h1 id="tutorial-intro-title" ref={heading} tabIndex={-1}>Conheça seu espaço</h1>
        <p>Aprenda a organizar a semana e iniciar suas sessões.</p>
      </header>
      <div className={styles.panel}>
        <div className={styles.mascot}>
          <CaipoTutorialMascot />
        </div>
        <div className={styles.copy}>
          <h2>Comece pelo cronograma</h2>
          <p>Você escolhe os dias e horários e o CAIPO distribui as matérias. Depois pode iniciar qualquer sessão no Pomodoro.</p>
        </div>
        <div className={styles.actions}>
          <button type="button" onClick={verEtapas}>Ver as etapas</button>
          <button type="button" onClick={sair}>Sair do tutorial</button>
        </div>
      </div>
    </section>
  );
}
