import { type PluginHost, pluginHostContext } from '@softistx/plugin-kit';
import { setupServer } from 'msw/node';
import { RouterContextProvider } from 'react-router';
import { createHandlers, resetStore } from '../mocks';

const ENDPOINT = 'https://api.test/graphql';

/** An msw server answering the plugin's operations from its seeded mocks. */
export const api = setupServer(...createHandlers());

/** The host's `execute()`: a real GraphQL POST, answered by the mocks. */
export function fakeHost(overrides: Partial<PluginHost> = {}): PluginHost {
	return {
		session: { userId: 'u1' },
		permissions: new Set(['notifications:read']),
		async execute(operation, variables) {
			const response = await fetch(ENDPOINT, {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ query: operation, variables }),
			});
			return response.json();
		},
		...overrides,
	};
}

export function contextOf(
	host: PluginHost = fakeHost(),
): RouterContextProvider {
	const context = new RouterContextProvider();
	context.set(pluginHostContext, host);
	return context;
}

export function seed(now = Date.parse('2026-10-31T12:00:00Z')): void {
	resetStore(undefined, now);
}
