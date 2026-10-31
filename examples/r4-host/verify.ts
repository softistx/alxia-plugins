#!/usr/bin/env bun
/**
 * R4, scripted: a plugin route module that lives in a workspace package's
 * compiled `dist/` is served by `react-router build` + `react-router-serve`,
 * and by `react-router dev`. Run it by hand (`bun run verify`); it needs the
 * workspace built (`bun run build` at the root) and is not part of CI.
 */
import { $ } from 'bun';

const DEV_PORT = Number(process.env['R4_DEV_PORT'] ?? 5391);
const PROD_PORT = Number(process.env['R4_PROD_PORT'] ?? 5392);

async function waitFor(url: string, ms = 30_000): Promise<Response> {
	const end = Date.now() + ms;
	for (;;) {
		try {
			return await fetch(url);
		} catch (error) {
			if (Date.now() > end) throw error;
			await Bun.sleep(250);
		}
	}
}

async function check(label: string, base: string): Promise<void> {
	const home = await waitFor(`${base}/`);
	if (!(await home.text()).includes('Host home')) {
		throw new Error(`${label}: host home did not render`);
	}
	const feed = await fetch(`${base}/plugin/feed`);
	const html = await feed.text();
	for (const expected of [
		'data-testid="plugin-route"',
		'hello from the host',
		'viewer ',
		'u1',
	]) {
		if (feed.status !== 200 || !html.includes(expected)) {
			throw new Error(
				`${label}: /plugin/feed (${feed.status}) lacks "${expected}"`,
			);
		}
	}
	console.log(`ok  ${label}: /plugin/feed rendered the plugin route`);
}

async function serving(
	command: string[],
	port: number,
	label: string,
): Promise<void> {
	const child = Bun.spawn(command, {
		env: { ...process.env, PORT: String(port) },
		stdout: 'pipe',
		stderr: 'pipe',
	});
	try {
		await check(label, `http://localhost:${port}`);
	} finally {
		child.kill();
		await child.exited;
	}
}

await $`bun run build`.quiet();
console.log('ok  react-router build');
await serving(
	['bunx', 'react-router-serve', './build/server/index.js'],
	PROD_PORT,
	'build (react-router-serve)',
);
await serving(
	['bunx', 'react-router', 'dev', '--port', String(DEV_PORT)],
	DEV_PORT,
	'dev (react-router dev)',
);
