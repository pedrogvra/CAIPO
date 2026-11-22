import { useId } from 'react';
import art from './caipo-face-art.json';
import styles from './CaipoFaceMotion.module.css';

const studyFacePosition = 'matrix(.721404 -.023299 .023265 .721579 195.29379 6.82577)';
const originalScale = 'scale(.6265947)';
// Feature centers in the overlay coordinate space for each original study illustration.
const studyCenters = {
  desktop: { moon: { x: 307.84, y: 100.71 }, star: { x: 241.66, y: 103.52 }, beak: { x: 275.8, y: 129.05 } },
  tablet: { moon: { x: 309.34, y: 101.38 }, star: { x: 241.25, y: 103.26 }, beak: { x: 276.03, y: 129.81 } },
  mobile: { moon: { x: 308.97, y: 101.38 }, star: { x: 240.88, y: 103.26 }, beak: { x: 275.66, y: 129.81 } },
};
const originalEyeCenters = {
  moon: { x: 308.51, y: 101.35 }, star: { x: 240.56, y: 103.55 },
};
// Center of the original closed stroke, excluding its three accent marks.
const studyWinkCenter = { x: 308.16, y: 109.19 };

function WinkMark({ className = styles.closedEye }: { className?: string }) {
  return (
    <g className={className}>
      <g transform={originalScale}>
        {art.wink.map(path => <path key={path.transform} {...path} />)}
      </g>
    </g>
  );
}

export function CaipoWink({ curious }: { curious: boolean }) {
  return (
    <>
      <g transform="matrix(1.5678 -.279366 .27936 1.56783 46.1319 30.65557)" fill="#1e55a8" fillRule="evenodd">
        <path d={art.star} transform={curious ? 'rotate(-3 60 139)' : undefined} />
        <g transform={curious ? 'rotate(4 153 140)' : undefined}>
          <path className={styles.openEye} d={art.moon} />
          <g transform="translate(1.17 -11.00)">
            <WinkMark />
          </g>
        </g>
      </g>
      <path d={art.tutorialBeak} fill="#ffde68" />
    </>
  );
}

export function CaipoStudyWink({ size, artwork }: {
  size: keyof typeof studyCenters;
  artwork: { src: string; width: number; height: number; transform?: string };
}) {
  const id = useId();
  const center = studyCenters[size].moon;
  const offset = `translate(${center.x - studyWinkCenter.x} ${center.y - studyWinkCenter.y})`;

  return (
    <>
      <defs>
        <mask id={id} x="285" y="76" width="50" height="50" maskUnits="userSpaceOnUse">
          <path d={art.studyEyes[0]} fill="#fff" stroke="#fff" strokeWidth="4" strokeLinejoin="round" />
        </mask>
      </defs>
      <g className={styles.studyWinkEye}>
        <StudyWinkMask />
        <g className={styles.studyPupil} style={{ transformOrigin: `${center.x}px ${center.y}px` }}>
          <g mask={`url(#${id})`}>
            <image href={artwork.src} width={artwork.width} height={artwork.height}
              transform={artwork.transform} preserveAspectRatio="none" />
          </g>
        </g>
      </g>
      <g transform={`${offset} ${studyFacePosition}`} fill="#1e55a8">
        <WinkMark className={styles.studyClosedEye} />
      </g>
    </>
  );
}

export function CaipoSurprise({ size }: { size: keyof typeof studyCenters }) {
  const { beak } = studyCenters[size];

  // Keep the eyes and beak silhouette painted by the study illustration. Only
  // the original eyebrows and the inside of the mouth are added to the face.
  return (
    <>
      {(['moon', 'star'] as const).map((eye, index) => (
        <g key={eye} transform={`translate(${studyCenters[size][eye].x - originalEyeCenters[eye].x}
          ${studyCenters[size][eye].y - originalEyeCenters[eye].y}) ${studyFacePosition} ${originalScale}`}>
          <path className={styles.startledBrows} fill="#1e55a8" {...art.startledBrows[index]} />
        </g>
      ))}
      <g transform={`translate(${beak.x} ${beak.y + 2.6}) scale(.34) translate(-168.31 -292.85)`}>
        <path className={styles.startledMouth} fill="#c75a53" {...art.startledMouth} />
      </g>
    </>
  );
}

function StudyWinkMask() {
  const id = useId();

  return (
    <>
      <defs>
        <path id={`${id}-features`} d={art.studyEyes[0]} strokeWidth="4" strokeLinejoin="round" />
        <clipPath id={`${id}-beam`}>
          <path d={art.studyLight} />
        </clipPath>
        <linearGradient id={`${id}-light`} gradientUnits="userSpaceOnUse" x1="388.564" y1="111.418" x2="326.978" y2="231.682">
          <stop stopColor="#fff4cd" />
          <stop offset="1" stopColor="#99927b" stopOpacity="0" />
        </linearGradient>
      </defs>
      <use href={`#${id}-features`} fill="#fff" stroke="#fff" />
      <use href={`#${id}-features`} fill={`url(#${id}-light)`} stroke={`url(#${id}-light)`}
        opacity=".25" clipPath={`url(#${id}-beam)`} />
    </>
  );
}
