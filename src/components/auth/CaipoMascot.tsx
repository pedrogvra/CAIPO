'use client';

import Image from 'next/image';
import { CaipoStudyWink, CaipoSurprise } from '@/components/caipo/CaipoFaceMotion';
import { useCaipoTheme } from '@/contexts/ThemeContext';
import { usePiscadinhaCaipo } from '@/hooks/usePiscadinhaCaipo';

const desktopMedia = '(width >= 1024px) and (aspect-ratio > 6/5)';
const tabletArt = '/auth/study-tablet.svg';
const mobileArt = '/auth/study-mobile.svg';

const faces = [
  {
    size: 'desktop', width: 920, height: 832,
    position: 'matrix(1.95 -.023 .017 1.95 79.5 154.7)',
    artworkPosition: 'matrix(.512767786 .006048030 -.004470283 .512767786 -40.073486198 -79.805994965)',
  },
  {
    size: 'tablet', width: 1753.75, height: 531.862,
    position: 'matrix(1.48 0 0 1.48 472.8 0)',
    artworkPosition: 'matrix(.675675676 0 0 .675675676 -319.459459459 0)',
  },
  { size: 'mobile', width: 544.969, height: 369.859, position: undefined, artworkPosition: undefined },
] as const;

type Expression = 'neutral' | 'surprised' | 'success';

function Face({ size, width, height, position, artworkPosition, desktopArt, expression, reacting }: typeof faces[number] & {
  desktopArt: string;
  expression: Expression;
  reacting: boolean;
}) {
  const artwork = {
    src: { desktop: desktopArt, tablet: tabletArt, mobile: mobileArt }[size],
    width, height, transform: artworkPosition,
  };

  return (
    <svg className={`auth-caipo-face auth-caipo-face--${size}`} viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" aria-hidden="true">
      <g transform={position}>
        {expression === 'surprised' ? (
          <g className="auth-caipo-surprise">
            <CaipoSurprise size={size} />
          </g>
        ) : (
          <image className="auth-caipo-primary" href="/auth/rosto-piscar.svg" width={544.969} height={369.859} />
        )}
        {expression === 'success' && (
          <g className="auth-caipo-success-wink">
            <CaipoStudyWink size={size} artwork={artwork} />
          </g>
        )}
        {reacting && (
          <g className="auth-caipo-wink">
            <CaipoStudyWink size={size} artwork={artwork} />
          </g>
        )}
      </g>
    </svg>
  );
}

export default function CaipoMascot({ expression = 'neutral' }: { expression?: Expression }) {
  const { theme } = useCaipoTheme();
  const { piscando, piscar } = usePiscadinhaCaipo();
  const canWink = expression !== 'surprised';
  const reacting = canWink && piscando;
  const desktopArt = theme === 'dark' ? '/auth/desktop-illustration-dark.png' : '/auth/desktop-illustration.png';

  return (
    <div className="auth-illustration">
      <div className="auth-illustration-scene" data-expression={expression} data-reacting={reacting || undefined}>
        <picture>
          <source media={desktopMedia} srcSet={desktopArt} width={920} height={832} />
          <source media="(min-width: 768px)" srcSet={tabletArt} width={1754} height={532} />
          <Image src={mobileArt} alt="" width={545} height={370} unoptimized loading="eager" fetchPriority="high" draggable={false} />
        </picture>
        {faces.map(face => <Face key={face.size} {...face} desktopArt={desktopArt} expression={expression} reacting={reacting} />)}
        {canWink && (
          <button
            type="button"
            className="auth-caipo-trigger"
            onClick={piscar}
            aria-label="Fazer o Caipo dar uma piscadinha"
            title="Toque em mim para uma piscadinha!"
          />
        )}
      </div>
    </div>
  );
}
