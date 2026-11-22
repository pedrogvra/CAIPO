'use client';

import { useEffect, useState } from 'react';
import { milissegundosAteProximoDia } from '@/lib/cronograma-dia';

/** Starts after hydration and follows the local calendar, including suspended tabs. */
export function useDataLocal(): Date | null {
  const [data, setData] = useState<Date | null>(null);

  useEffect(() => {
    let timer: number;

    const atualizar = () => {
      window.clearTimeout(timer);
      const agora = new Date();
      setData(agora);
      timer = window.setTimeout(atualizar, milissegundosAteProximoDia(agora) + 1);
    };
    const aoVoltarParaAba = () => {
      if (document.visibilityState === 'visible') atualizar();
    };

    timer = window.setTimeout(atualizar, 0);
    window.addEventListener('focus', atualizar);
    document.addEventListener('visibilitychange', aoVoltarParaAba);

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('focus', atualizar);
      document.removeEventListener('visibilitychange', aoVoltarParaAba);
    };
  }, []);

  return data;
}
