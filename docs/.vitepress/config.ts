import { defineConfig } from 'vitepress';

const isDesktopBuild = process.argv.some((argument) => argument.includes('dist-desktop'));

export default defineConfig({
	title: 'Bitphase',
	description: 'Documentation for the Bitphase chiptune tracker',
	base: '/docs/',
	outDir: '../dist/docs',
	cleanUrls: false,
	appearance: 'dark',
	head: [['link', { rel: 'icon', href: '/docs/logo.svg' }]],
	themeConfig: {
		logo: '/logo.svg',
		siteTitle: 'Bitphase',
		nav: [
			{ text: 'Docs', link: '/' },
			...(isDesktopBuild ? [] : [{ text: 'Open tracker', link: 'https://bitphase.app/' }])
		],
		sidebar: [
			{
				text: 'Start',
				items: [
					{ text: 'Introduction', link: '/' },
					{ text: 'Glossary', link: '/glossary' },
					{ text: 'Getting started', link: '/getting-started' }
				]
			},
			{
				text: 'Writing music',
				items: [
					{ text: 'Pattern editor', link: '/pattern-editor' },
					{ text: 'Order list', link: '/order-list' },
					{ text: 'Effects', link: '/effects' },
					{ text: 'Keyboard', link: '/keyboard' },
					{ text: 'Piano roll', link: '/piano-roll' },
					{ text: 'Lua scripts', link: '/scripts' }
				]
			},
			{
				text: 'Making sounds',
				items: [
					{ text: 'Instruments', link: '/instruments' },
					{ text: 'Tables', link: '/tables' }
				]
			},
			{
				text: 'Project and app',
				items: [
					{ text: 'Chip settings', link: '/chip-settings' },
					{ text: 'Import & export', link: '/import-export' },
					{ text: 'Settings', link: '/settings' }
				]
			}
		],
		socialLinks: [{ icon: 'github', link: 'https://github.com/paator/bitphase' }],
		search: {
			provider: 'local'
		},
		outline: {
			level: [2, 3]
		}
	}
});
