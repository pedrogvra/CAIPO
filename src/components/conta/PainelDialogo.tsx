'use client';

import { useEffect, useId, useRef, type ReactNode } from 'react';
import Image from 'next/image';
import styles from './PainelDialogo.module.css';

type PainelDialogoProps = {
  titulo: string;
  descricao?: string;
  fechar: () => void;
  children: ReactNode;
  className?: string;
  bloqueado?: boolean;
};

export default function PainelDialogo({ titulo, descricao, fechar, children, className = '', bloqueado }: PainelDialogoProps) {
  const dialogo = useRef<HTMLDialogElement>(null);
  const tituloId = useId();

  useEffect(() => {
    const elemento = dialogo.current;
    if (!elemento) return;
    elemento.showModal();
    return () => elemento.close();
  }, []);

  return (
    <dialog
      ref={dialogo}
      className={`${styles.dialogo} ${className}`}
      aria-labelledby={tituloId}
      aria-describedby={descricao ? tituloId + '-descricao' : undefined}
      onCancel={event => {
        event.preventDefault();
        if (!bloqueado) fechar();
      }}
      onClick={event => {
        const alvo = event.currentTarget;
        if (event.target !== alvo || bloqueado) return;
        const { left, right, top, bottom } = alvo.getBoundingClientRect();
        if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) fechar();
      }}
    >
      <div className={styles.alca} aria-hidden="true" />
      <header className={styles.cabecalho}>
        <h2 id={tituloId}>{titulo}</h2>
        <button type="button" className={styles.fechar} aria-label="Fechar" onClick={fechar} disabled={bloqueado}>
          <Image className={styles.iconeDesktop} src="/configuracoes/fechar.svg" alt="" width={21} height={21} loading="eager" />
          <Image className={styles.iconeCompacto} src="/configuracoes/fechar-compacto.svg" alt="" width={20} height={20} loading="eager" />
        </button>
      </header>
      {descricao && <p id={tituloId + '-descricao'} className={styles.texto}>{descricao}</p>}
      {children}
    </dialog>
  );
}
