'use client';

import Image from 'next/image';
import { CaipoWink } from '@/components/caipo/CaipoFaceMotion';
import { usePiscadinhaCaipo } from '@/hooks/usePiscadinhaCaipo';
import type { ExpressaoTutorial } from '@/lib/tutorial-caipo';
import styles from './CaipoTutorialMascot.module.css';

export default function CaipoTutorialMascot({
  expressao = 'acolhedor',
}: { expressao?: ExpressaoTutorial }) {
  const { piscando, piscar } = usePiscadinhaCaipo();
  const atual = piscando ? 'piscando' : expressao;
  const rosto = expressao === 'curioso' ? 'curioso' : 'piscar';

  return (
    <button type="button" className={styles.mascot} onClick={piscar}
      aria-label="Fazer o Caipo dar uma piscadinha" title="Toque em mim para uma piscadinha!"
      data-testid="tutorial-mascot" data-expression={atual} data-reacting={piscando || undefined}>
      <Image className={styles.body} src="/tutorial/caipo-corpo.svg" alt="" width={561} height={716} priority draggable={false} />
      <Image key={rosto} className={styles.face} data-curious={rosto === 'curioso' || undefined}
        src={`/tutorial/caipo-rosto-${rosto}.svg`} hidden={piscando}
        alt="" width={561} height={716} loading="eager" draggable={false} />
      {piscando && (
        <svg className={styles.face} viewBox="0 0 561 716" data-wink-art aria-hidden="true">
          <CaipoWink curious={rosto === 'curioso'} />
        </svg>
      )}
    </button>
  );
}
