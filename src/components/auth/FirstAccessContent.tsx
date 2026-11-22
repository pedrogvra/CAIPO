import type { ReactNode } from 'react';
import Image from 'next/image';
import AccessThemeButton from './AccessThemeButton';
import './first-access.css';

export default function FirstAccessContent({ title, stage, children }: {
  title: string;
  stage?: string;
  children: ReactNode;
}) {
  return (
    <div className="first-access-page">
      <header className="first-access-header">
        <Image src="/dashboard/logo.svg" alt="Caipo" width={105} height={26} />
        <AccessThemeButton />
      </header>
      <div className="first-access-scroll">
        <section className="first-access-panel" aria-labelledby="first-access-title">
          <div className="first-access-heading">
            <h1 id="first-access-title">{title}</h1>
            {stage && <p>{stage}</p>}
          </div>
          {children}
        </section>
      </div>
    </div>
  );
}
