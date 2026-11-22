'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { useNotificacao } from '@/contexts/NotificacaoContext';
import AuthLayout from '@/components/auth/AuthLayout';
import { BlocoSkeleton, SkeletonConteudo } from '@/components/layout/Carregamento';
import AuthTitle from '@/components/auth/AuthTitle';

const steps = [
  {
    title: 'Boas-vindas',
    description: 'Eu sou o Caipo. Vou ajudar você a organizar suas matérias, seus horários e suas pausas.',
  },
  {
    title: 'Como funciona',
    description: 'Responda ao questionário e monte um cronograma que caiba na sua semana.',
  },
  {
    title: 'Vamos começar?',
    description: 'Você pode salvar suas respostas e terminar o questionário depois.',
  },
];

export default function OnboardingPage() {
  const router = useRouter();
  const { usuario, loading, refreshUsuario } = useAuth();
  const { notificarSucesso, notificarErro } = useNotificacao();
  const [step, setStep] = useState(0);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!loading && !usuario) router.push('/login');
  }, [usuario, loading, router]);

  const handleNext = async () => {
    if (step < steps.length - 1) {
      setStep(s => s + 1);
    } else {
      setSaving(true);
      try {
        const response = await fetch('/api/usuario/onboarding', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ primeiro_acesso: false }),
        });
        const data = await response.json().catch(() => null) as { success?: boolean } | null;
        if (!response.ok || data?.success !== true) {
          throw new Error('Não foi possível salvar a configuração do perfil.');
        }
        await refreshUsuario();
        notificarSucesso('Introdução concluída com sucesso!');
        router.push('/questionario');
      } catch {
        notificarErro('Não foi possível salvar a configuração do perfil. Tente novamente.');
      } finally {
        setSaving(false);
      }
    }
  };

  if (loading || !usuario) {
    return (
      <AuthLayout variant="onboarding">
        <SkeletonConteudo label="Carregando introdução">
          <BlocoSkeleton largura="72%" altura="28px" />
          <BlocoSkeleton />
          <BlocoSkeleton largura="68%" />
          <BlocoSkeleton altura="46px" />
        </SkeletonConteudo>
      </AuthLayout>
    );
  }

  const currentStep = steps[step];
  const lastStep = step === steps.length - 1;

  return (
    <AuthLayout variant="onboarding" introStep={step + 1}>
      <div className="auth-form auth-intro">
        <div key={step} className="auth-intro-content caipo-content-in">
          <p className="auth-intro-label">Etapa {step + 1} de {steps.length}</p>
          <div className="auth-intro-progress" aria-hidden="true">
            {steps.map(({ title }, index) => (
              <span key={title} className={index <= step ? 'auth-intro-step-done' : undefined} />
            ))}
          </div>
          <AuthTitle title={currentStep.title} description={currentStep.description} />
        </div>
        <div className="auth-form-actions">
          <button className="auth-form-button" type="button" onClick={handleNext} disabled={saving}>
            {saving ? 'Aguarde...' : lastStep ? 'Começar questionário' : 'Continuar'}
          </button>
          {step > 0 && (
            <button className="auth-form-link" type="button" onClick={() => setStep((current) => current - 1)} disabled={saving}>
              ←&nbsp; Voltar
            </button>
          )}
        </div>
      </div>
    </AuthLayout>
  );
}
