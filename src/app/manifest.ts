import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Caipo – Plataforma Inteligente de Estudos',
    short_name: 'Caipo',
    start_url: '/',
    scope: '/',
    lang: 'pt-BR',
    display: 'standalone',
    background_color: '#edf3fb',
    theme_color: '#15366a',
    icons: [
      { src: '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' },
      { src: '/auth/mascot.svg', sizes: 'any', type: 'image/svg+xml' },
    ],
  };
}
