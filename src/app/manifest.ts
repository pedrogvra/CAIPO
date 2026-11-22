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
      { src: '/caipo-icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/caipo-icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/caipo-icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      { src: '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' },
    ],
  };
}
