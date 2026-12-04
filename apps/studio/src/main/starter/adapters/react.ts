import { STARTER_BACKSTOP_JS, STARTER_PORT_GUARD_JS, STARTER_SERVER_FILE } from '../scaffold.js';
import type { BlankTemplate } from '@studio/events';
import type { ManagerChoice, StarterAdapter } from '../adapter.js';

// Exact pins the user's project inherits, proven as a set: bump together, with `react.pty.ts` run.
export const REACT_PINS = {
  '@tanstack/react-router': '1.170.32',
  '@tanstack/router-plugin': '1.168.35',
  '@types/react': '19.2.18',
  '@types/react-dom': '19.2.5',
  '@vitejs/plugin-react': '6.1.0',
  react: '19.2.8',
  'react-dom': '19.2.8',
  typescript: '5.9.3',
  vite: '8.2.2',
} as const;

// Exact pins from Decathlon's private registry; installing them needs the user signed in to it.
export const VITAMIN_PLAY_PINS = {
  '@vtmn-play/design-tokens': '0.31.0',
  '@vtmn-play/fonts': '0.1.2',
  '@vtmn-play/react': '0.49.0',
} as const;

// Only the dashboard template imports icons and the brand asset.
const DASHBOARD_PINS = {
  '@vtmn-play/assets': '0.15.7',
  '@vtmn-play/icons': '0.14.10',
} as const;

export const VITAMIN_PLAY_REGISTRY = 'https://europe-npm.pkg.dev/tnt-managed-wtbe/global-npm/';

function packageJson(manager: ManagerChoice | undefined, template: BlankTemplate): string {
  const pick = (names: readonly (keyof typeof REACT_PINS)[]): Record<string, string> =>
    Object.fromEntries(names.map((name) => [name, REACT_PINS[name]]));
  const manifest: Record<string, unknown> = {
    name: 'new-project',
    private: true,
    type: 'module',
    // Only the versioned form: a corepack pnpm/yarn shim refuses a bare name.
    ...(manager?.version !== undefined ? { packageManager: `${manager.name}@${manager.version}` } : {}),
    scripts: { dev: 'vite' },
    ...(template === 'dashboard' ? { 'vtmn-play': { experimental: true } } : {}),
    dependencies: {
      ...pick(['@tanstack/react-router', 'react', 'react-dom']),
      ...VITAMIN_PLAY_PINS,
      ...(template === 'dashboard' ? DASHBOARD_PINS : {}),
    },
    devDependencies: pick([
      '@tanstack/router-plugin',
      '@types/react',
      '@types/react-dom',
      '@vitejs/plugin-react',
      'typescript',
      'vite',
    ]),
  };
  return `${JSON.stringify(manifest, null, 2)}\n`;
}

const GITIGNORE = 'node_modules\ndist\n';

const NPMRC = `registry=https://registry.npmjs.org/
@vtmn-play:registry=${VITAMIN_PLAY_REGISTRY}
`;

const AGENT_INSTRUCTIONS = `# Design system

This project is built with Vitamin Play, Decathlon's design system. \`@vtmn-play/react\`, its design tokens and the Decathlon font are installed and imported in \`src/main.tsx\`.

- Build every screen with \`Vp*\` components and \`--vp-semantic-*\` tokens; do not write raw HTML controls, hard-coded colors or other UI libraries.
- Use the \`design-system\` skill, when the project has it, to look up components, props, tokens and usage guidelines before writing UI.
`;

const TSCONFIG_JSON = `{
  "compilerOptions": {
    "target": "ES2022",
    "lib": [
      "ES2022",
      "DOM",
      "DOM.Iterable"
    ],
    "module": "ESNext",
    "moduleResolution": "bundler",
    "jsx": "react-jsx",
    "strict": true,
    "noEmit": true,
    "skipLibCheck": true,
    "isolatedModules": true
  },
  "include": [
    "src",
    "vite.config.ts"
  ]
}
`;

const VITE_CONFIG_TS = `import { tanstackRouter } from '@tanstack/router-plugin/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
export default defineConfig({ plugins: [tanstackRouter({ target: 'react', autoCodeSplitting: true }), react()] });
`;

const INDEX_HTML = `<!doctype html><html lang="en"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width, initial-scale=1"/><title>New project</title></head>
<body><div id="root"></div><script type="module" src="/src/main.tsx"></script></body></html>
`;

const MAIN_TSX = `import { createRouter, RouterProvider } from '@tanstack/react-router';
import { createRoot } from 'react-dom/client';
import { routeTree } from './routeTree.gen';
import '@vtmn-play/design-tokens/foundations';
import '@vtmn-play/fonts/decathlon';
import './styles.css';
const router = createRouter({ routeTree });
declare module '@tanstack/react-router' { interface Register { router: typeof router } }
createRoot(document.getElementById('root')!).render(<RouterProvider router={router} />);
`;

const ROOT_ROUTE_TSX = `import { createRootRoute, Outlet } from '@tanstack/react-router';
export const Route = createRootRoute({ component: () => <Outlet /> });
`;

const INDEX_ROUTE_TSX = `import { createFileRoute } from '@tanstack/react-router';
export const Route = createFileRoute('/')({ component: Index });
function Index() {
  return <main><p>This is a blank page.<br />Use the chat to start designing the page.</p></main>;
}
`;

// Generated, and shipped in the init commit: a reopen renders before the plugin's first regeneration.
const ROUTE_TREE_GEN_TS = `/* eslint-disable */

// @ts-nocheck

// noinspection JSUnusedGlobalSymbols

// This file was automatically generated by TanStack Router.
// You should NOT make any changes in this file as it will be overwritten.
// Additionally, you should also exclude this file from your linter and/or formatter to prevent it from being checked or modified.

import { Route as rootRouteImport } from './routes/__root'
import { Route as IndexRouteImport } from './routes/index'

const IndexRoute = IndexRouteImport.update({
  id: '/',
  path: '/',
  getParentRoute: () => rootRouteImport,
} as any)

export interface FileRoutesByFullPath {
  '/': typeof IndexRoute
}
export interface FileRoutesByTo {
  '/': typeof IndexRoute
}
export interface FileRoutesById {
  __root__: typeof rootRouteImport
  '/': typeof IndexRoute
}
export interface FileRouteTypes {
  fileRoutesByFullPath: FileRoutesByFullPath
  fullPaths: '/'
  fileRoutesByTo: FileRoutesByTo
  to: '/'
  id: '__root__' | '/'
  fileRoutesById: FileRoutesById
}
export interface RootRouteChildren {
  IndexRoute: typeof IndexRoute
}

declare module '@tanstack/react-router' {
  interface FileRoutesByPath {
    '/': {
      id: '/'
      path: '/'
      fullPath: '/'
      preLoaderRoute: typeof IndexRouteImport
      parentRoute: typeof rootRouteImport
    }
  }
}

const rootRouteChildren: RootRouteChildren = {
  IndexRoute: IndexRoute,
}
export const routeTree = rootRouteImport
  ._addFileChildren(rootRouteChildren)
  ._addFileTypes<FileRouteTypes>()
`;

const STYLES_CSS = `:root{color-scheme:light dark;font-family:system-ui}body{margin:0;min-height:100vh;display:grid;place-items:center}p{margin:0;text-align:center;color:#9ca3af}
`;


const DASHBOARD_ROOT_ROUTE_TSX = `import VpLogoDecathlonCoreSymbolBrandAsset from '@vtmn-play/assets/react/VpLogoDecathlonCoreSymbolBrandAsset';
import VpHomeIcon from '@vtmn-play/icons/react/VpHomeIcon';
import VpSettingsIcon from '@vtmn-play/icons/react/VpSettingsIcon';
import { VpSidebar, VpSidebarBody, VpSidebarHeader, VpSidebarNavigation, VpSidebarNavigationGroup, VpSidebarNavigationItem } from '@vtmn-play/react/experimental/VpSidebar';
import { createRootRoute, Link, Outlet } from '@tanstack/react-router';

export const Route = createRootRoute({ component: Shell });

function Shell() {
  return (
    <div className="shell">
      <aside className="shell-sidebar">
        <VpSidebar aria-label="Main navigation">
          <VpSidebarHeader>
            <div className="brand">
              <VpLogoDecathlonCoreSymbolBrandAsset width={28} aria-hidden="true" />
              <span className="vp-subtitle-m">My app</span>
            </div>
          </VpSidebarHeader>
          <VpSidebarBody>
            <VpSidebarNavigation>
              <VpSidebarNavigationGroup label="Menu">
                <VpSidebarNavigationItem asChild selected icon={<VpHomeIcon size={24} />}>
                  <Link to="/">Overview</Link>
                </VpSidebarNavigationItem>
                <VpSidebarNavigationItem asChild icon={<VpSettingsIcon size={24} />}>
                  <Link to="/">Settings</Link>
                </VpSidebarNavigationItem>
              </VpSidebarNavigationGroup>
            </VpSidebarNavigation>
          </VpSidebarBody>
        </VpSidebar>
      </aside>
      <div className="shell-content">
        <header className="shell-header">
          <h1 className="vp-title-s">Overview</h1>
        </header>
        <main className="shell-main">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
`;

const DASHBOARD_INDEX_ROUTE_TSX = `import { createFileRoute } from '@tanstack/react-router';
export const Route = createFileRoute('/')({ component: Index });
function Index() {
  return <p className="vp-body-m">Use the chat to start designing this page.</p>;
}
`;

const DASHBOARD_STYLES_CSS = `:root{color-scheme:light dark}body{margin:0;min-height:100vh;background:var(--vp-semantic-color-background-alternative);color:var(--vp-semantic-color-content-neutral)}
.shell{display:flex;min-height:100vh}.shell-sidebar{position:sticky;top:0;height:100vh;overflow-y:auto;flex-shrink:0}
.brand{display:flex;align-items:center;gap:8px}.shell-content{display:flex;flex:1;min-width:0;flex-direction:column}
.shell-header{position:sticky;top:0;display:flex;min-height:72px;align-items:center;padding:0 24px;background:var(--vp-semantic-color-background-main);border-bottom:1px solid var(--vp-semantic-color-border-quiet)}
.shell-header h1{margin:0}.shell-main{flex:1;padding:24px}
`;

// No backticks below (template literal); Vite's `allowedHosts` default is the foreign-Host guard here.
const SERVER_MJS = `import { createServer } from 'vite';
${STARTER_PORT_GUARD_JS}
const server = await createServer({ server: { port: PORT, strictPort: true, host: '127.0.0.1' }, logLevel: 'silent' });
await server.listen();
console.log('starter ready http://127.0.0.1:' + PORT);
${STARTER_BACKSTOP_JS}
`;

export function reactFiles(manager?: ManagerChoice, template: BlankTemplate = 'scratch'): Readonly<Record<string, string>> {
  const dashboard = template === 'dashboard';
  return {
    'package.json': packageJson(manager, template),
    '.gitignore': GITIGNORE,
    '.npmrc': NPMRC,
    'AGENTS.md': AGENT_INSTRUCTIONS,
    'CLAUDE.md': AGENT_INSTRUCTIONS,
    'tsconfig.json': TSCONFIG_JSON,
    'vite.config.ts': VITE_CONFIG_TS,
    'index.html': INDEX_HTML,
    'src/main.tsx': MAIN_TSX,
    'src/routes/__root.tsx': dashboard ? DASHBOARD_ROOT_ROUTE_TSX : ROOT_ROUTE_TSX,
    'src/routes/index.tsx': dashboard ? DASHBOARD_INDEX_ROUTE_TSX : INDEX_ROUTE_TSX,
    'src/routeTree.gen.ts': ROUTE_TREE_GEN_TS,
    'src/styles.css': dashboard ? DASHBOARD_STYLES_CSS : STYLES_CSS,
    [STARTER_SERVER_FILE]: SERVER_MJS,
  };
}

export const REACT_MARKERS = ['src/routes', 'src/routeTree.gen.ts'] as const;

export const REACT_ADAPTER: StarterAdapter = {
  id: 'react',
  install: true,
  files: reactFiles,
  briefing: (port) =>
    `When this project was opened, Onlook started its Vite dev server for it on port ` +
    `${String(port)} through \`server.mjs\`, which Onlook owns. The project is Vite + React + ` +
    'TypeScript with TanStack Router file-based routes: a page is a file under `src/routes/` ' +
    'and its URL is the filename (`src/routes/pricing.tsx` is `/pricing`), so a variant of a ' +
    'page is a new file and a frame pointed at its URL — never a toggle inside one component. ' +
    '`src/routeTree.gen.ts` is generated; do not edit it. Everything else is yours to edit ' +
    'freely. Only ' +
    'if you replace the toolchain — a different framework, a different dev server — start ' +
    'your own on another port and report it with `server_running`; Onlook retires its server ' +
    `when it hears from you. Port ${String(port)} is taken until then.`,
};
