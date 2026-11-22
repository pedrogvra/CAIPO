import type { CSSProperties, ReactNode } from 'react';

export function Spinner({ label, className = '' }: { label: string; className?: string }) {
  return <div className={`caipo-spinner ${className}`} role="status" aria-label={label}>
    <span className="sr-only">{label}</span>
    <span aria-hidden="true" />
  </div>;
}

export function BlocoSkeleton({ largura, altura }: { largura?: string; altura?: string }) {
  const style = { '--skeleton-width': largura, '--skeleton-height': altura } as CSSProperties;
  return <span className="caipo-skeleton-block" style={style} aria-hidden="true" />;
}

export function SkeletonConteudo({ label, children, className = '' }: { label: string; children: ReactNode; className?: string }) {
  return <div className={`caipo-skeleton ${className}`} role="status" aria-label={label}>
    <span className="sr-only">{label}</span>
    <div className="caipo-skeleton-content" aria-hidden="true">{children}</div>
  </div>;
}

export function SkeletonLista({ label }: { label: string }) {
  return <SkeletonConteudo label={label}>
    {[0, 1, 2].map(linha => <div key={linha} className="caipo-skeleton-row">
      <BlocoSkeleton largura="min(60%, 270px)" />
      <BlocoSkeleton largura="80px" altura="24px" />
    </div>)}
  </SkeletonConteudo>;
}

type Pagina = 'inicio' | 'pomodoro' | 'flashcards' | 'frequencia' | 'configuracoes' | 'questionario' | 'perfil' | 'acesso';

const titulos: Record<Pagina, string> = {
  inicio: 'Carregando início',
  pomodoro: 'Carregando Pomodoro',
  flashcards: 'Carregando biblioteca de flashcards',
  frequencia: 'Carregando frequência',
  configuracoes: 'Carregando configurações',
  questionario: 'Carregando questionário',
  perfil: 'Carregando perfil de estudos',
  acesso: 'Carregando formulário de acesso',
};

export function SkeletonPagina({ pagina }: { pagina: Pagina }) {
  return (
    <SkeletonConteudo label={titulos[pagina]} className={`caipo-skeleton-page caipo-skeleton-${pagina}`}>
      {pagina !== 'inicio' && <BlocoSkeleton largura="min(230px, 65%)" altura="32px" />}
      {pagina === 'pomodoro' ? (
        <div className="caipo-skeleton-columns">
          <div className="caipo-skeleton-panel caipo-skeleton-clock">
            <BlocoSkeleton altura="42px" />
            <BlocoSkeleton largura="min(70%, 220px)" altura="88px" />
            <BlocoSkeleton largura="min(60%, 180px)" altura="46px" />
            <BlocoSkeleton largura="120px" />
          </div>
          <div className="caipo-skeleton-panel">
            <BlocoSkeleton largura="58%" altura="24px" />
            <Spinner label="Consultando cronograma do dia" />
          </div>
        </div>
      ) : pagina === 'inicio' || pagina === 'frequencia' || pagina === 'configuracoes' ? (
        <div className="caipo-skeleton-columns">
          {pagina === 'inicio' && (
            <div className="caipo-skeleton-panel caipo-skeleton-welcome">
              <BlocoSkeleton largura="min(60%, 260px)" altura="24px" />
              <BlocoSkeleton largura="min(72%, 320px)" altura="44px" />
              <BlocoSkeleton largura="min(50%, 180px)" altura="44px" />
            </div>
          )}
          <div className="caipo-skeleton-panel">
            <BlocoSkeleton largura="64%" altura="26px" />
            <BlocoSkeleton largura="85%" />
            <BlocoSkeleton largura="135px" altura="44px" />
          </div>
          <div className="caipo-skeleton-panel">
            <BlocoSkeleton largura="55%" altura="24px" />
            <BlocoSkeleton altura="70px" />
            <BlocoSkeleton largura="55%" />
          </div>
          {pagina === 'inicio' && (
            <div className="caipo-skeleton-panel caipo-skeleton-schedule">
              <BlocoSkeleton largura="min(55%, 195px)" altura="24px" />
              <Spinner label="Consultando cronograma de hoje" />
            </div>
          )}
        </div>
      ) : pagina === 'flashcards' ? (
        <div className="caipo-skeleton-panel">
          <BlocoSkeleton altura="44px" />
          {[0, 1, 2].map(linha => <div key={linha} className="caipo-skeleton-row">
            <BlocoSkeleton largura="min(60%, 270px)" />
            <BlocoSkeleton largura="80px" altura="24px" />
          </div>)}
        </div>
      ) : (
        <div className="caipo-skeleton-panel">
          <BlocoSkeleton largura="72%" altura="24px" />
          <BlocoSkeleton altura="44px" />
          <BlocoSkeleton altura="44px" />
          <BlocoSkeleton largura="145px" altura="44px" />
        </div>
      )}
    </SkeletonConteudo>
  );
}
