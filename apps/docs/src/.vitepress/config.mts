import { defineConfig } from 'vitepress';

const esNav = [
  { text: 'Inicio rápido', link: '/inicio-rapido' },
  { text: 'Ahorrar tokens', link: '/tokens' },
  { text: 'Especificación', link: '/especificacion' },
];
const enNav = [
  { text: 'Quick start', link: '/en/quick-start' },
  { text: 'Save tokens', link: '/en/tokens' },
  { text: 'Specification', link: '/en/specification' },
];

export default defineConfig({
  title: 'AgentCity',
  description: 'La sala de control de los agentes de código',
  outDir: '../dist',
  cacheDir: '../node_modules/.vitepress-cache',
  cleanUrls: false,
  lastUpdated: false,
  locales: {
    root: {
      label: 'Español',
      lang: 'es',
      themeConfig: {
        nav: esNav,
        sidebar: [
          {
            text: 'Guía',
            items: [
              { text: 'Introducción y principios', link: '/' },
              { text: 'Inicio rápido', link: '/inicio-rapido' },
              { text: 'Gastar menos tokens', link: '/tokens' },
              { text: 'Integraciones', link: '/integraciones' },
              { text: 'Políticas y aprobaciones', link: '/politicas' },
              { text: 'Memoria verificada', link: '/memoria' },
            ],
          },
          {
            text: 'Referencia',
            items: [
              { text: 'Agent Activity Protocol v0.1', link: '/especificacion' },
              { text: 'Protocolo del engine', link: '/protocolo-engine' },
              { text: 'Servidor de equipo', link: '/servidor' },
              { text: 'Privacidad y seguridad', link: '/privacidad' },
              { text: 'Contribuir y adaptadores', link: '/contribuir' },
            ],
          },
        ],
      },
    },
    en: {
      label: 'English',
      lang: 'en',
      description: 'The control room for coding agents',
      themeConfig: {
        nav: enNav,
        sidebar: [
          {
            text: 'Guide',
            items: [
              { text: 'Introduction and principles', link: '/en/' },
              { text: 'Quick start', link: '/en/quick-start' },
              { text: 'Spend fewer tokens', link: '/en/tokens' },
              { text: 'Integrations', link: '/en/integrations' },
              { text: 'Policies and approvals', link: '/en/policies' },
              { text: 'Verified memory', link: '/en/memory' },
            ],
          },
          {
            text: 'Reference',
            items: [
              { text: 'Agent Activity Protocol v0.1', link: '/en/specification' },
              { text: 'Engine protocol', link: '/en/engine-protocol' },
              { text: 'Team server', link: '/en/team-server' },
              { text: 'Privacy and security', link: '/en/privacy' },
              { text: 'Contributing and adapters', link: '/en/contributing' },
            ],
          },
        ],
      },
    },
  },
  themeConfig: {
    footer: { message: 'MIT License' },
  },
});
