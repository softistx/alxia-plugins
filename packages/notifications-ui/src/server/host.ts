import {
	type PluginHost,
	type PluginSession,
	pluginHostContext,
} from '@softistx/plugin-kit';
import { data, type RouterContextProvider } from 'react-router';

/** The arguments React Router hands a loader or an action. */
export interface RouteArgs {
	readonly request: Request;
	readonly context: Readonly<RouterContextProvider>;
}

/** The host's BFF context; a route module without one is a host wiring bug. */
export function hostOf(context: Readonly<RouterContextProvider>): PluginHost {
	return context.get(pluginHostContext);
}

/** The signed-in viewer, or a 401 the host's error boundary words. */
export function sessionOf(host: PluginHost): PluginSession {
	if (!host.session) throw data({ message: 'Sign in first.' }, 401);
	return host.session;
}

/** What a failed operation tells the page. */
export interface Failure {
	readonly ok: false;
	readonly status: number;
	readonly message: string;
}

/** The status the API named (`extensions.http.status`), else 502. */
function statusOf(error: {
	readonly extensions?: Readonly<Record<string, unknown>> | undefined;
}): number {
	const http = error.extensions?.['http'] as { status?: number } | undefined;
	return http?.status ?? 502;
}

/** Runs an operation as the viewer; a GraphQL error comes back as a `Failure`. */
export async function attempt<Data>(
	host: PluginHost,
	operation: string,
	variables?: Record<string, unknown>,
): Promise<{ readonly ok: true; readonly data: Data } | Failure> {
	const result = await host.execute<Data>(operation, variables);
	const error = result.errors?.[0];
	if (error || !result.data) {
		return {
			ok: false,
			status: error ? statusOf(error) : 502,
			message: error?.message ?? 'The notifications could not be read.',
		};
	}
	return { ok: true, data: result.data };
}

/** Like `attempt`, for a loader: a failure is thrown as a response the boundary words. */
export async function run<Data>(
	host: PluginHost,
	operation: string,
	variables?: Record<string, unknown>,
): Promise<Data> {
	const result = await attempt<Data>(host, operation, variables);
	if (!result.ok) {
		throw data({ message: result.message }, result.status);
	}
	return result.data;
}
