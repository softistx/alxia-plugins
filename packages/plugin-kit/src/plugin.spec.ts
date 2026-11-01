import { describe, expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
	LocaleCollisionError,
	mergeLocales,
	mergeMockHandlers,
	seedMocks,
} from './merge';
import { defineUiPlugin, menuFor } from './plugin';
import { pluginRoute } from './routes';

const plugin = defineUiPlugin({
	name: 'notes',
	menu: [
		{
			id: 'feed',
			labelKey: 'notes.menu',
			icon: 'bell',
			to: 'feed',
			placement: 'side',
			permission: 'notes:read',
		},
		{
			id: 'prefs',
			labelKey: 'notes.prefs',
			icon: 'cog',
			to: 'prefs',
			placement: 'settings',
		},
	],
	locales: {
		en: { title: 'Notes', nested: { a: 'A' } },
		fr: { title: 'Notes' },
	},
	mocks: {
		handlers: [],
		seed: (db) => void (db as any).seeded?.push?.('notes'),
	},
});

describe('mergeLocales', () => {
	test('spreads a plugin under its namespace', () => {
		expect(mergeLocales('en', { app: { name: 'X' } }, [plugin])).toEqual({
			app: { name: 'X' },
			notes: { title: 'Notes', nested: { a: 'A' } },
		});
	});
	test('throws when the host already owns the namespace, naming the keys', () => {
		let error: unknown;
		try {
			mergeLocales('en', { notes: { title: 'Mine' } }, [plugin]);
		} catch (e) {
			error = e;
		}
		expect(error).toBeInstanceOf(LocaleCollisionError);
		expect((error as LocaleCollisionError).keys).toEqual(['title']);
	});
	test('skips a locale the plugin lacks', () => {
		expect(mergeLocales('de', { a: 1 }, [plugin])).toEqual({ a: 1 });
	});
});

describe('mocks and menu', () => {
	test('handlers concatenate and seeds run in order', () => {
		expect(mergeMockHandlers([plugin, plugin])).toEqual([]);
		const seeded: string[] = [];
		seedMocks([plugin], { seeded } as never);
		expect(seeded).toEqual(['notes']);
	});
	test('the menu is filtered by placement and permission', () => {
		expect(menuFor([plugin], 'side', new Set()).map((i) => i.id)).toEqual([]);
		expect(
			menuFor([plugin], 'side', new Set(['notes:read'])).map((i) => i.id),
		).toEqual(['feed']);
		expect(menuFor([plugin], 'settings', new Set()).map((i) => i.id)).toEqual([
			'prefs',
		]);
	});
});

describe('pluginRoute', () => {
	const root = mkdtempSync(join(tmpdir(), 'plugin-route-'));
	const pkg = join(root, 'node_modules', '@softistx', 'x-ui');
	mkdirSync(join(pkg, 'dist', 'routes'), { recursive: true });
	writeFileSync(join(pkg, 'dist', 'routes', 'feed.js'), 'export default null');
	writeFileSync(
		join(pkg, 'package.json'),
		JSON.stringify({
			name: '@softistx/x-ui',
			exports: { './routes/*': { import: './dist/routes/*.js' } },
		}),
	);
	const appDirectory = join(root, 'app');
	mkdirSync(appDirectory);

	test('is relative to the app directory', () => {
		expect(pluginRoute('@softistx/x-ui/routes/feed', { appDirectory })).toBe(
			'../node_modules/@softistx/x-ui/dist/routes/feed.js',
		);
	});
	test('fails at build time for a missing package, export or file', () => {
		expect(() =>
			pluginRoute('@softistx/none/routes/feed', { appDirectory }),
		).toThrow('not installed');
		expect(() => pluginRoute('@softistx/x-ui/other', { appDirectory })).toThrow(
			'no export',
		);
		expect(() =>
			pluginRoute('@softistx/x-ui/routes/gone', { appDirectory }),
		).toThrow('does not exist');
		expect(() => pluginRoute('@softistx/x-ui', { appDirectory })).toThrow(
			'expected',
		);
	});
});
