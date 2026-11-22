'use client';

import dynamic from 'next/dynamic';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { SkeletonPagina } from '@/components/layout/Carregamento';

const PomodoroTimer = dynamic(() => import('./PomodoroTimer'), {
  loading: () => <PomodoroLoading />,
});

export function prepararPomodoro() {
  void import('./PomodoroTimer').catch(() => {
    // Navigation retains the component's normal loading and error handling.
  });
}

function PomodoroLoading() {
  const pathname = usePathname();
  return pathname === '/pomodoro'
    ? <SkeletonPagina pagina="pomodoro" />
    : null;
}

export default function PomodoroRuntime() {
  const pathname = usePathname();
  const [visitado, setVisitado] = useState(pathname === '/pomodoro');

  // Keep the timer mounted after the first visit so breaks can follow navigation.
  if (!visitado && pathname === '/pomodoro') setVisitado(true);

  return visitado ? <PomodoroTimer /> : null;
}
