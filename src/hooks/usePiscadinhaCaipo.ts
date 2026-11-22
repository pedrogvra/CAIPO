'use client';

import { useEffect, useRef, useState } from 'react';

export function usePiscadinhaCaipo() {
  const [piscando, setPiscando] = useState(false);
  const reacao = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (reacao.current !== null) clearTimeout(reacao.current);
    reacao.current = null;
  }, []);

  function piscar() {
    if (reacao.current !== null) return;
    setPiscando(true);
    reacao.current = setTimeout(() => {
      reacao.current = null;
      setPiscando(false);
    }, 1050);
  }

  return { piscando, piscar };
}
