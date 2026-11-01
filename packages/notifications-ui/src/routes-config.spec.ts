import { existsSync, mkdirSync, mkdtempSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
	notificationsPublicRoutes,
	notificationsRoutes,
} from './routes-config';

const pkg = resolve(import.meta.dirname, '..');
const built = existsSync(join(pkg, 'dist/routes/feed.js'));

/** A host app directory whose node_modules links to the package, as an install does. */
function hostApp(): string {
	const root = mkdtempSync(join(tmpdir(), 'notifications-ui-host-'));
	mkdirSync(join(root, 'app'));
	mkdirSync(join(root, 'node_modules/@softistx'), { recursive: true });
	symlinkSync(pkg, join(root, 'node_modules/@softistx/notifications-ui'));
	return join(root, 'app');
}

// Needs `bun run build` first, like pluginRoute itself ("was it built?").
describe.skipIf(!built)('notificationsRoutes', () => {
	it('resolves the route modules of the built package', () => {
		const appDirectory = hostApp();
		const routes = notificationsRoutes({ base: 'notifications', appDirectory });
		expect(routes.map((r) => r.path)).toEqual([
			'notifications/feed',
			'notifications/preferences',
			'notifications/bell',
		]);
		for (const route of routes) {
			// The real path of the file: a workspace link resolves to the package itself.
			expect(route.file).toMatch(/\/dist\/routes\/\w+\.js$/);
			expect(existsSync(resolve(appDirectory, route.file))).toBe(true);
		}
	});

	it('mounts the unsubscribe page apart, for a public layout', () => {
		const [route] = notificationsPublicRoutes({
			base: 'notifications',
			appDirectory: hostApp(),
		});
		expect(route?.path).toBe('notifications/unsubscribe');
	});

	it('fails at build time when the package is not installed', () => {
		expect(() =>
			notificationsRoutes({ base: 'n', appDirectory: '/nonexistent/app' }),
		).toThrow(/not installed/);
	});
});
