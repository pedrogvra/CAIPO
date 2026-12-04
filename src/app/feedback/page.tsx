'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { useCaipoTheme } from '@/contexts/ThemeContext';
import Image from 'next/image';
import Link from 'next/link';
import FirstAccessContent from '@/components/auth/FirstAccessContent';
import { BlocoSkeleton, SkeletonConteudo } from '@/components/layout/Carregamento';
import { calcularPerfil } from '@/services/algoritmos/calcularPerfil';
import { resumirDesempenhoEscolar } from '@/services/caipo/dadosIniciais';
import { resumirPontosDiagnostico } from '@/services/caipo/diagnosticoInicial';
import type { EstadoAtual } from '@/services/caipo/types';

type ProgressoQuestionario = {
  pontuacao_atual?: number | null;
  respostas_json?: EstadoAtual | null;
};

type RespostaProgressoQuestionario = {
  progresso?: ProgressoQuestionario | null;
};

export default function FeedbackPage() {
  const router = useRouter();
  const { usuario, loading } = useAuth();
  const { theme } = useCaipoTheme();
  const [perfil, setPerfil] = useState<ReturnType<typeof calcularPerfil> | null>(null);
  const [resumoDesempenho, setResumoDesempenho] = useState<string | null>(null);
  const [resumoPontos, setResumoPontos] = useState<ReturnType<typeof resumirPontosDiagnostico>>({ pontosFortes: [], aDesenvolver: [] });
  const [carregando, setCarregando] = useState(true);

  useEffect(() => {
    if (!loading && !usuario) router.push('/login');
  }, [usuario, loading, router]);

  useEffect(() => {
    if (!usuario) return;
    fetch('/api/questionario/progresso').then(r => r.json()).then((d: RespostaProgressoQuestionario) => {
      if (d.progresso) {
        const p = d.progresso;
        const estado = p.respostas_json;
        const resultado = calcularPerfil(p.pontuacao_atual || 0, {}, []);
        setPerfil(resultado);
        setResumoDesempenho(resumirDesempenhoEscolar(
          estado?.dados_iniciais?.desempenho_escolar,
          estado?.dados_iniciais?.area_dificuldade,
        ));
        setResumoPontos(resumirPontosDiagnostico(estado?.diagnostico_inicial?.respostas));
      }
      setCarregando(false);
    }).catch(() => setCarregando(false));
  }, [usuario]);

  if (loading || !usuario || carregando || !perfil) {
    const isLoading = loading || !usuario || carregando;
    return (
      <FirstAccessContent title="Seu perfil de estudos">
        <div className="first-access-card">
          {isLoading ? <SkeletonConteudo label="Calculando seu perfil">
            <BlocoSkeleton largura="70%" altura="28px" />
            <BlocoSkeleton />
            <BlocoSkeleton largura="82%" />
            <BlocoSkeleton altura="64px" />
          </SkeletonConteudo> : <>
            <p role="status">Questionário não concluído ainda.</p>
            <div className="first-access-actions">
              <Link href="/questionario" className="first-access-action">Responder questionário</Link>
            </div>
          </>}
        </div>
      </FirstAccessContent>
    );
  }

  const headline = perfil.classificacao === 'verde'
    ? 'Seu plano pode avançar com blocos de foco.'
    : 'Seu plano pode começar com blocos curtos.';
  const pontosFortes = resumoPontos.pontosFortes.join(', ');
  const aDesenvolver = resumoPontos.aDesenvolver.join(', ');
  const temResumoPerfil = Boolean(resumoDesempenho || pontosFortes || aDesenvolver);
  const recommendations = [
    {
      title: 'Blocos de foco',
      text: '25 a 50 min, conforme sua disponibilidade.',
    },
    {
      title: 'Pausas',
      text: 'Reserve 5 min entre blocos.',
    },
    {
      title: 'Revisão',
      text: 'Separe um dia para recuperar o conteúdo.',
    },
  ];

  return (
    <FirstAccessContent title="Seu perfil de estudos">
      <div className="first-access-card first-access-card--result caipo-content-in">
        <Image className="first-access-mascot" src={theme === 'dark' ? '/auth/feedback-wink-dark.png' : '/auth/feedback-wink.png'} alt="" width={165} height={187} loading="eager" unoptimized />
        <Image className="first-access-profile-compact" src="/auth/feedback-caipo-compact.svg" alt="" width={63.8559} height={72.5905} loading="eager" />
        <div className="first-access-body">
          <h2>{headline}</h2>
          {temResumoPerfil && (
            <p className="first-access-summary">
              {resumoDesempenho && <>{resumoDesempenho} </>}
              {pontosFortes && <><strong>Pontos fortes:</strong> {pontosFortes}. </>}
              {aDesenvolver && <><strong>A desenvolver:</strong> {aDesenvolver}.</>}
            </p>
          )}
          <div className="first-access-tips">
            {recommendations.map(({ title, text }) => (
              <section className="first-access-tip" key={title}>
                <h3>{title}</h3>
                <p>{text}</p>
              </section>
            ))}
          </div>
          <div className="first-access-actions">
            <Link href="/cronograma" className="first-access-action">Montar cronograma</Link>
            <Link href="/dashboard" className="first-access-link first-access-link--outline">Ir para o Início</Link>
          </div>
        </div>
      </div>
    </FirstAccessContent>
  );
}
