'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { PomodoroEstado } from '@/types/pomodoro';
import { formatTime } from '@/lib/utils';

interface UsePomodoroProps {
  tempoFoco: number; // minutes
  tempoPausaCurta: number;
  tempoPausaLonga: number;
  sessoesAntesPausaLonga: number;
  onSessaoConcluida?: (duracao: number) => void;
  onSessaoInterrompida?: (duracao: number, motivo: string) => void;
  onPausaConcluida?: () => boolean;
}

interface UsePomodoroReturn {
  estado: PomodoroEstado;
  tempoRestante: number;
  duracaoTotal: number;
  tempoFormatado: string;
  focosConcluidos: number;
  iniciado: boolean;
  pausado: boolean;
  focoTerminaEm: number | null;
  iniciar: (modo?: PomodoroEstado, minutosFoco?: number) => void;
  pausar: () => void;
  retomar: () => void;
  pular: () => void;
  finalizar: (motivo?: string) => void;
  resetar: () => void;
  definirModo: (modo: PomodoroEstado) => void;
}

export function usePomodoro({
  tempoFoco,
  tempoPausaCurta,
  tempoPausaLonga,
  sessoesAntesPausaLonga,
  onSessaoConcluida,
  onSessaoInterrompida,
  onPausaConcluida,
}: UsePomodoroProps): UsePomodoroReturn {
  const [estado, setEstado] = useState<PomodoroEstado>('idle');
  const [tempoRestante, setTempoRestante] = useState(tempoFoco * 60);
  const [duracaoDaSessao, setDuracaoDaSessao] = useState(tempoFoco * 60);
  const [focosConcluidos, setFocosConcluidos] = useState(0);
  const [iniciado, setIniciado] = useState(false);
  const [pausado, setPausado] = useState(false);
  const [fimEm, setFimEm] = useState(0);
  const intervalRef = useRef<NodeJS.Timeout | null>(null);
  const tempoIniciadoRef = useRef<number>(0);
  const audioContextRef = useRef<AudioContext | null>(null);
  const cicloRef = useRef(0);
  const conclusaoRef = useRef(-1);
  const duracaoFocoRef = useRef(tempoFoco);
  const montadoRef = useRef(true);

  const obterAudioContext = useCallback(() => {
    if (typeof window === 'undefined') return;

    const AudioContextClass = window.AudioContext ||
      (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextClass) return;
    if (!audioContextRef.current) audioContextRef.current = new AudioContextClass();
    return audioContextRef.current;
  }, []);

  const tocarSomDeConclusao = useCallback((modo: PomodoroEstado) => {
    const audioContext = obterAudioContext();
    if (!audioContext) return;
    void audioContext.resume();

    const frequencias = modo === 'focus'
      ? [660, 880]
      : modo === 'pausa_longa'
        ? [523, 659, 784]
        : [784, 988];

    frequencias.forEach((frequencia, indice) => {
      const oscillator = audioContext.createOscillator();
      const ganho = audioContext.createGain();
      const inicio = audioContext.currentTime + indice * 0.18;
      oscillator.frequency.value = frequencia;
      oscillator.type = 'sine';
      ganho.gain.setValueAtTime(0.0001, inicio);
      ganho.gain.exponentialRampToValueAtTime(0.18, inicio + 0.02);
      ganho.gain.exponentialRampToValueAtTime(0.0001, inicio + 0.16);
      oscillator.connect(ganho);
      ganho.connect(audioContext.destination);
      oscillator.start(inicio);
      oscillator.stop(inicio + 0.18);
    });

  }, [obterAudioContext]);

  const clearTimer = () => {
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
  };

  const getDuracaoAtual = useCallback((est: PomodoroEstado) => {
    switch (est) {
      case 'focus': return tempoFoco * 60;
      case 'pausa_curta': return tempoPausaCurta * 60;
      case 'pausa_longa': return tempoPausaLonga * 60;
      default: return tempoFoco * 60;
    }
  }, [tempoFoco,tempoPausaCurta,tempoPausaLonga]);

  const iniciarTimer = useCallback((duracaoInicial: number) => {
    setDuracaoDaSessao(duracaoInicial);
    setTempoRestante(duracaoInicial);
    tempoIniciadoRef.current = Date.now() + duracaoInicial * 1000;
    setFimEm(tempoIniciadoRef.current);
    cicloRef.current++;
    clearTimer();
    intervalRef.current = setInterval(() => {
      const restante=Math.max(0,Math.ceil((tempoIniciadoRef.current-Date.now())/1000));
      if(restante===0)clearTimer();
      setTempoRestante(restante);
    }, 1000);
  }, []);

  const encerrarCicloCompleto = useCallback(() => {
    setFocosConcluidos(total => total >= sessoesAntesPausaLonga ? 0 : total);
  }, [sessoesAntesPausaLonga]);

  // Auto-advance when timer hits 0
  useEffect(() => {
    if (tempoRestante === 0 && iniciado && !pausado) {
      const ciclo=cicloRef.current;
      void Promise.resolve().then(()=>{
      if(!montadoRef.current||conclusaoRef.current===ciclo||ciclo!==cicloRef.current)return;
      conclusaoRef.current=ciclo;
      tocarSomDeConclusao(estado);
      if (estado === 'focus') {
        const duracaoReal = duracaoFocoRef.current;
        onSessaoConcluida?.(duracaoReal);
        const total = Math.min(focosConcluidos + 1, sessoesAntesPausaLonga);
        setFocosConcluidos(total);
        if (total === sessoesAntesPausaLonga) {
          setEstado('pausa_longa');
          iniciarTimer(tempoPausaLonga * 60);
        } else {
          setEstado('pausa_curta');
          iniciarTimer(tempoPausaCurta * 60);
        }
      } else {
        if (estado === 'pausa_longa') encerrarCicloCompleto();
        if (onPausaConcluida?.() === false) {
          setEstado('idle');
          setIniciado(false);
          setPausado(false);
          setTempoRestante(tempoFoco * 60);
        } else {
          setEstado('focus');
          duracaoFocoRef.current=tempoFoco;
          iniciarTimer(tempoFoco * 60);
        }
      }
      });
    }
  }, [tempoRestante, iniciado, pausado, estado, focosConcluidos, sessoesAntesPausaLonga, tempoFoco, tempoPausaCurta, tempoPausaLonga, iniciarTimer, encerrarCicloCompleto, onSessaoConcluida, onPausaConcluida,tocarSomDeConclusao]);

  useEffect(() => {
    montadoRef.current = true;
    return () => {
      montadoRef.current = false;
      clearTimer();
      void audioContextRef.current?.close();
    };
  }, []);

  const iniciar = useCallback((modo?: PomodoroEstado, minutosFoco=tempoFoco) => {
    void obterAudioContext()?.resume();
    const modoInicial = modo ?? (estado === 'idle' ? 'focus' : estado);
    if(modoInicial==='focus'){
      if(!Number.isInteger(minutosFoco)||minutosFoco<=0||minutosFoco>1440)return;
      duracaoFocoRef.current=minutosFoco;
      encerrarCicloCompleto();
    }
    const duracaoInicial = modoInicial === 'focus'
      ? minutosFoco * 60
      : modoInicial === 'pausa_curta'
        ? tempoPausaCurta * 60
        : tempoPausaLonga * 60;
    setEstado(modoInicial);
    setIniciado(true);
    setPausado(false);
    iniciarTimer(duracaoInicial);
  }, [estado, tempoFoco, tempoPausaCurta, tempoPausaLonga, iniciarTimer, encerrarCicloCompleto, obterAudioContext]);

  const definirModo = useCallback((modo: PomodoroEstado) => {
    cicloRef.current++;
    clearTimer();
    const duracao = getDuracaoAtual(modo);
    setEstado(modo);
    setIniciado(false);
    setPausado(false);
    setTempoRestante(duracao);
    if (modo === 'focus') encerrarCicloCompleto();
  }, [getDuracaoAtual, encerrarCicloCompleto]);

  const pausar = useCallback(() => {
    // Invalidate a completion queued just before the user paused at zero.
    cicloRef.current++;
    clearTimer();
    setTempoRestante(Math.max(0,Math.ceil((tempoIniciadoRef.current-Date.now())/1000)));
    setPausado(true);
  }, []);

  const retomar = useCallback(() => {
    setPausado(false);
    tempoIniciadoRef.current = Date.now() + tempoRestante * 1000;
    setFimEm(tempoIniciadoRef.current);
    clearTimer();
    intervalRef.current = setInterval(() => {
      const restante=Math.max(0,Math.ceil((tempoIniciadoRef.current-Date.now())/1000));
      if(restante===0)clearTimer();
      setTempoRestante(restante);
    }, 1000);
  }, [tempoRestante]);

  const pular = useCallback(() => {
    clearTimer();
    if (estado === 'focus') {
      setEstado('pausa_curta');
      iniciarTimer(tempoPausaCurta * 60);
    } else {
      encerrarCicloCompleto();
      setEstado('focus');
      duracaoFocoRef.current=tempoFoco;
      iniciarTimer(tempoFoco * 60);
    }
  }, [estado, tempoPausaCurta, tempoFoco, iniciarTimer, encerrarCicloCompleto]);

  const finalizar = useCallback((motivo?: string) => {
    cicloRef.current++;
    clearTimer();
    const duracaoReal = Math.max(0,Math.floor((duracaoFocoRef.current*60-tempoRestante)/60));
    if (motivo && estado==='focus') onSessaoInterrompida?.(duracaoReal, motivo);
    setEstado('idle');
    setIniciado(false);
    setPausado(false);
    setTempoRestante(tempoFoco * 60);
  }, [tempoFoco, tempoRestante, estado, onSessaoInterrompida]);

  const resetar = useCallback(() => {
    cicloRef.current++;
    clearTimer();
    setEstado('idle');
    setIniciado(false);
    setPausado(false);
    setTempoRestante(tempoFoco * 60);
    setFocosConcluidos(0);
  }, [tempoFoco]);

  useEffect(() => {
    let cancelado=false;
    if (!iniciado && !pausado) {
      const estadoBase = estado === 'idle' ? 'focus' : estado;
      const duracaoAtual = getDuracaoAtual(estadoBase);
      void Promise.resolve().then(()=>{if(!cancelado)setTempoRestante(duracaoAtual);});
    }
    return()=>{cancelado=true;};
  }, [tempoFoco, tempoPausaCurta, tempoPausaLonga, estado, iniciado, pausado, getDuracaoAtual]);

  return {
    estado,
    tempoRestante,
    duracaoTotal: iniciado || pausado ? duracaoDaSessao : getDuracaoAtual(estado),
    tempoFormatado: formatTime(tempoRestante),
    focosConcluidos,
    iniciado,
    pausado,
    focoTerminaEm: estado === 'focus' && iniciado && !pausado ? fimEm : null,
    iniciar,
    pausar,
    retomar,
    pular,
    finalizar,
    resetar,
    definirModo,
  };
}
