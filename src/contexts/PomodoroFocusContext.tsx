'use client';

import { createContext, useCallback, useContext, useRef, useState } from 'react';
import PainelDialogo from '@/components/conta/PainelDialogo';
import dialogo from '@/components/conta/PainelDialogo.module.css';

interface PomodoroFocusContextValue {
  registerFocusGuard: (onLeaveFocus: () => void) => () => void;
  requestNavigation: (onNavigate: () => void) => void;
}

const PomodoroFocusContext = createContext<PomodoroFocusContextValue | null>(null);

export function PomodoroFocusProvider({ children }: { children: React.ReactNode }) {
  const onLeaveFocusRef = useRef<(() => void) | null>(null);
  const [pendingNavigation, setPendingNavigation] = useState<(() => void) | null>(null);

  const registerFocusGuard = useCallback((onLeaveFocus: () => void) => {
    onLeaveFocusRef.current = onLeaveFocus;
    return () => {
      if (onLeaveFocusRef.current === onLeaveFocus) onLeaveFocusRef.current = null;
    };
  }, []);

  const requestNavigation = useCallback((onNavigate: () => void) => {
    if (!onLeaveFocusRef.current) {
      onNavigate();
      return;
    }
    setPendingNavigation(() => onNavigate);
  }, []);

  const cancelNavigation = () => setPendingNavigation(null);

  const confirmNavigation = () => {
    const onLeaveFocus = onLeaveFocusRef.current;
    const onNavigate = pendingNavigation;
    setPendingNavigation(null);
    onLeaveFocus?.();
    onLeaveFocusRef.current = null;
    onNavigate?.();
  };

  return (
    <PomodoroFocusContext.Provider value={{ registerFocusGuard, requestNavigation }}>
      {children}
      {pendingNavigation && (
        <PainelDialogo
          titulo="Deseja sair do Pomodoro?"
          descricao="Sair encerra a sessão de foco atual."
          fechar={cancelNavigation}
          className={dialogo.decisao}
        >
          <div className={dialogo.acoes}>
            <button type="button" className={`${dialogo.botao} ${dialogo.secundario}`} onClick={cancelNavigation}>Continuar</button>
            <button type="button" className={`${dialogo.botao} ${dialogo.perigo}`} onClick={confirmNavigation}>Sair</button>
          </div>
        </PainelDialogo>
      )}
    </PomodoroFocusContext.Provider>
  );
}

export function usePomodoroFocus() {
  const context = useContext(PomodoroFocusContext);
  if (!context) throw new Error('usePomodoroFocus must be used within PomodoroFocusProvider');
  return context;
}
