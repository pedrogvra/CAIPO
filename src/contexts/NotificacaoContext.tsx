'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { consumirConfirmacaoPendente } from '@/lib/notificacoes';
import styles from './NotificacaoContext.module.css';

type Tipo = 'sucesso' | 'erro';
interface Notificacao { id: number; mensagem: string; tipo: Tipo }
interface NotificacaoContextValue {
  notificarSucesso: (mensagem: string) => void;
  notificarErro: (mensagem: string) => void;
}

const NotificacaoContext = createContext<NotificacaoContextValue | null>(null);

function Aviso({ aviso, fechar }: { aviso: Notificacao; fechar: (id: number) => void }) {
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const restanteRef = useRef(aviso.tipo === 'erro' ? 8000 : 6000);
  const iniciouRef = useRef(0);
  const hoverRef = useRef(false);
  const focoRef = useRef(false);

  const pausar = useCallback(() => {
    if (timerRef.current === null) return;
    clearTimeout(timerRef.current);
    timerRef.current = null;
    restanteRef.current = Math.max(0, restanteRef.current - (performance.now() - iniciouRef.current));
  }, []);

  const retomar = useCallback(() => {
    if (hoverRef.current || focoRef.current || timerRef.current !== null) return;
    iniciouRef.current = performance.now();
    timerRef.current = setTimeout(() => fechar(aviso.id), restanteRef.current);
  }, [fechar, aviso.id]);

  useEffect(() => {
    retomar();
    return pausar;
  }, [retomar, pausar]);

  return (
    <div
      className={`${styles.aviso} ${aviso.tipo === 'erro' ? styles.erro : styles.sucesso}`}
      role={aviso.tipo === 'erro' ? 'alert' : 'status'}
      aria-live={aviso.tipo === 'erro' ? 'assertive' : 'polite'}
      aria-atomic="true"
      onMouseEnter={() => { hoverRef.current = true; pausar(); }}
      onMouseLeave={() => { hoverRef.current = false; retomar(); }}
      onFocusCapture={() => { focoRef.current = true; pausar(); }}
      onBlurCapture={event => {
        if (event.currentTarget.contains(event.relatedTarget)) return;
        focoRef.current = false;
        retomar();
      }}
    >
      <span className={styles.icone} aria-hidden="true">
        {aviso.tipo === 'erro' ? '!' : <svg viewBox="0 0 20 20" fill="none"><path d="m4 10 4 4 8-8" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" /></svg>}
      </span>
      <p>{aviso.mensagem}</p>
      <button type="button" onClick={() => fechar(aviso.id)} aria-label="Fechar notificação">×</button>
    </div>
  );
}

export function NotificacaoProvider({ children }: { children: React.ReactNode }) {
  const [aviso, setAviso] = useState<Notificacao | null>(null);
  const proximoId = useRef(0);
  const fechar = useCallback((id: number) => setAviso(atual => atual?.id === id ? null : atual), []);
  const mostrar = useCallback((mensagem: string, tipo: Tipo) => {
    if (!mensagem.trim()) return;
    setAviso({ id: ++proximoId.current, mensagem: mensagem.trim(), tipo });
  }, []);
  const notificarSucesso = useCallback((mensagem: string) => mostrar(mensagem, 'sucesso'), [mostrar]);
  const notificarErro = useCallback((mensagem: string) => mostrar(mensagem, 'erro'), [mostrar]);
  const value = useMemo(() => ({ notificarSucesso, notificarErro }), [notificarSucesso, notificarErro]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const mensagem = consumirConfirmacaoPendente();
      if (mensagem) notificarSucesso(mensagem);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [notificarSucesso]);

  return (
    <NotificacaoContext.Provider value={value}>
      {children}
      <div className={styles.regiao}>
        {aviso && <Aviso key={aviso.id} aviso={aviso} fechar={fechar} />}
      </div>
    </NotificacaoContext.Provider>
  );
}

export function useNotificacao() {
  const context = useContext(NotificacaoContext);
  if (!context) throw new Error('useNotificacao must be used within NotificacaoProvider');
  return context;
}
