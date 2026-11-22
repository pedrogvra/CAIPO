'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import AccessThemeButton from './AccessThemeButton';
import CaipoMascot from './CaipoMascot';

type AuthVariant = 'login' | 'cadastro' | 'recovery' | 'onboarding';

export default function AuthLayout({ children, variant, introStep, expression }: {
  children: ReactNode;
  variant: AuthVariant;
  introStep?: number;
  expression?: 'surprised' | 'success';
}) {
  const shellRef = useRef<HTMLDivElement>(null);
  const formRef = useRef<HTMLDivElement>(null);
  const scene = expression ?? (variant === 'cadastro' || introStep === 3 ? 'success' : undefined);
  const logo = <Image className="auth-logo" src="/dashboard/logo.svg" alt="Caipo" width={222} height={55} priority />;

  useEffect(() => {
    if (!introStep) return;
    if (shellRef.current) shellRef.current.scrollTop = 0;
    if (formRef.current) formRef.current.scrollTop = 0;
  }, [introStep]);

  return (
    <div className={`auth-shell auth-shell--${variant}`} ref={shellRef}>
      <div className="auth-panel" data-intro-step={introStep}>
        <div className="auth-header">
          {variant === 'onboarding' ? (
            <Link href="/dashboard" aria-label="Pular introdução e ir para o Início">{logo}</Link>
          ) : logo}
          <AccessThemeButton />
        </div>
        <CaipoMascot expression={scene} />
        <div className="auth-body" ref={formRef}>
          <div className="auth-form-card">{children}</div>
        </div>
      </div>
    </div>
  );
}
