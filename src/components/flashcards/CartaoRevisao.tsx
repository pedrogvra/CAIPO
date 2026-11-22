'use client';

import { useId, useRef, useState, type PointerEvent, type Ref } from 'react';
import styles from './CartaoRevisao.module.css';

type Props = {
  pergunta: string;
  resposta: string;
  virado: boolean;
  onVirar: () => void;
  onAvaliar: (acertou: boolean) => void;
  exemplo?: boolean;
  respostaId?: string;
  botaoRef?: Ref<HTMLButtonElement>;
};

export default function CartaoRevisao({ pergunta, resposta, virado, onVirar, onAvaliar, exemplo, respostaId, botaoRef }: Props) {
  const id = useId();
  const [arrasto, setArrasto] = useState(0);
  const gesto = useRef<{ ponteiro: number; x: number; y: number } | null>(null);
  const houveArrasto = useRef(false);

  function iniciar(event: PointerEvent<HTMLButtonElement>) {
    if (!event.isPrimary || event.button !== 0) return;
    houveArrasto.current = false;
    gesto.current = { ponteiro: event.pointerId, x: event.clientX, y: event.clientY };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function deslocamento(event: PointerEvent<HTMLButtonElement>) {
    const inicio = gesto.current;
    if (!inicio || inicio.ponteiro !== event.pointerId) return 0;
    const x = event.clientX - inicio.x;
    const y = event.clientY - inicio.y;
    if (Math.max(Math.abs(x), Math.abs(y)) >= 8) houveArrasto.current = true;
    return virado && Math.abs(x) > Math.abs(y) * 1.35 ? x : 0;
  }

  function cancelar(event: PointerEvent<HTMLButtonElement>) {
    if (gesto.current?.ponteiro !== event.pointerId) return;
    gesto.current = null;
    setArrasto(0);
  }

  function soltar(event: PointerEvent<HTMLButtonElement>) {
    const x = deslocamento(event);
    const limiar = Math.min(96, event.currentTarget.clientWidth * .24);
    cancelar(event);
    if (limiar > 0 && Math.abs(x) >= limiar) onAvaliar(x > 0);
  }

  const perguntaId = `${id}-pergunta`;
  const versoId = respostaId ?? `${id}-resposta`;
  const rotulo = virado
    ? exemplo ? 'Mostrar pergunta do cartão de exemplo' : 'Mostrar pergunta'
    : exemplo ? 'Virar cartão de exemplo e mostrar resposta' : 'Mostrar resposta';
  const direcao = arrasto < -14 ? 'errei' : arrasto > 14 ? 'acertei' : undefined;

  return (
    <button
      ref={botaoRef} type="button" className={styles.cartao}
      data-virado={virado} data-exemplo={exemplo || undefined} data-arrasto={direcao}
      aria-label={rotulo} aria-describedby={virado ? versoId : perguntaId} aria-pressed={virado}
      style={arrasto ? { translate: `${Math.max(-20, Math.min(20, arrasto * .32))}px 0` } : undefined}
      onPointerDown={iniciar}
      onPointerMove={event => setArrasto(deslocamento(event))}
      onPointerUp={soltar}
      onPointerCancel={cancelar}
      onLostPointerCapture={cancelar}
      onClick={event => { if (event.detail === 0 || !houveArrasto.current) onVirar(); }}
    >
      <span className={styles.cartaoInterno}>
        <span className={`${styles.face} ${styles.frente}`} aria-hidden={virado}>
          <span className={styles.rotulo}>Pergunta</span>
          <span id={perguntaId} className={styles.texto}>{pergunta}</span>
          <span className={styles.virar}>Virar cartão <span aria-hidden="true">↻</span></span>
        </span>
        <span className={`${styles.face} ${styles.verso}`} aria-hidden={!virado}>
          <span className={styles.rotulo}>Resposta</span>
          <span id={versoId} className={styles.texto}>{resposta}</span>
          <span className={styles.virar}>Ver pergunta <span aria-hidden="true">↻</span></span>
        </span>
      </span>
      {direcao && <span className={styles.resultado} aria-hidden="true">{direcao === 'acertei' ? 'Acertei →' : '← Errei'}</span>}
    </button>
  );
}
