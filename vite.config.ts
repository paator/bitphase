import type { ResolvedConfig, ViteDevServer } from 'vite';
import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import tailwindcss from '@tailwindcss/vite';
import Icons from 'unplugin-icons/vite';
import { execSync } from 'child_process';
import { createReadStream, existsSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { isAbsolute, join, relative, resolve } from 'path';

function getGitCommitHash() {
	try {
		return execSync('git rev-parse --short HEAD').toString().trim();
	} catch {
		return 'unknown';
	}
}

function getBuildDate() {
	return new Date().toISOString().split('T')[0];
}

function serviceWorkerAssets(desktop: boolean) {
	let outDir = 'dist';
	return {
		name: 'sw-cache-version',
		apply: 'build' as const,
		configResolved(config: ResolvedConfig) {
			outDir = config.build.outDir;
		},
		closeBundle() {
			const swPath = join(outDir, 'sw.js');
			if (desktop) {
				rmSync(swPath, { force: true });
				rmSync(join(outDir, 'manifest.json'), { force: true });
				return;
			}
			const content = readFileSync(swPath, 'utf-8');
			writeFileSync(swPath, content.replace('__BUILD_VERSION__', getGitCommitHash()));
		}
	};
}

function servePublicModuleImportsInDev() {
	return {
		name: 'serve-public-module-imports-dev',
		apply: 'serve' as const,
		configureServer(server: ViteDevServer) {
			server.middlewares.use((req, res, next) => {
				const requestUrl = req.url ?? '';
				const queryIndex = requestUrl.indexOf('?');
				const pathname = queryIndex === -1 ? requestUrl : requestUrl.slice(0, queryIndex);
				const query = queryIndex === -1 ? '' : requestUrl.slice(queryIndex + 1);

				if (!pathname.endsWith('.js') || !new URLSearchParams(query).has('import')) {
					next();
					return;
				}

				let decodedPathname: string;
				try {
					decodedPathname = decodeURIComponent(pathname);
				} catch {
					next();
					return;
				}

				const publicDir = resolve(server.config.publicDir);
				const filePath = resolve(publicDir, `.${decodedPathname}`);
				const relativePath = relative(publicDir, filePath);
				if (
					relativePath.startsWith('..') ||
					isAbsolute(relativePath) ||
					!existsSync(filePath)
				) {
					next();
					return;
				}

				res.statusCode = 200;
				res.setHeader('Content-Type', 'text/javascript');
				createReadStream(filePath).pipe(res);
			});
		}
	};
}

function serveDocsInDev() {
	return {
		name: 'serve-docs-dev',
		apply: 'serve' as const,
		configureServer(server: ViteDevServer) {
			let docsServer: Promise<{ url: string; close: () => Promise<void> }> | null = null;

			async function startDocsServer() {
				const { createServer } = await import('vitepress');
				const docs = await createServer('docs');
				await docs.listen();
				return { url: docs.resolvedUrls!.local[0], close: () => docs.close() };
			}

			server.httpServer?.once('close', () => {
				void docsServer?.then(({ close }) => close()).catch(() => {});
			});
			server.middlewares.use('/docs', async (req, res, next) => {
				try {
					docsServer ??= startDocsServer();
					const { url } = await docsServer;
					const page = (req.url ?? '/').slice(1).replace(/^index\.html/, '');
					res.writeHead(302, { Location: new URL(page, url).href });
					res.end();
				} catch (error) {
					docsServer = null;
					next(error);
				}
			});
		}
	};
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => ({
	base: '/',
	assetsInclude: ['**/*.wasm'],
	build: {
		target: 'esnext',
		rollupOptions: {
			external: (id) =>
				id === 'ayumi-constants.js' ||
				id.endsWith('/ayumi-constants.js') ||
				id === '/ayumi-constants.js'
		}
	},
	plugins: [
		{
			name: 'desktop-html',
			transformIndexHtml(html) {
				return mode === 'desktop' ? html.replace(/<link rel="manifest"[^>]*>/, '') : html;
			}
		},
		svelte(),
		tailwindcss(),
		Icons({
			compiler: 'svelte'
		}),
		serviceWorkerAssets(mode === 'desktop'),
		servePublicModuleImportsInDev(),
		serveDocsInDev()
	],
	define: {
		'import.meta.env.VITE_COMMIT_HASH': JSON.stringify(getGitCommitHash()),
		'import.meta.env.VITE_BUILD_DATE': JSON.stringify(getBuildDate())
	}
}));
