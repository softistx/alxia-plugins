import { createContext } from 'react-router';

/** The signed-in viewer, as the host's server knows them. */
export interface PluginSession {
	readonly userId: string;
	readonly locale?: string;
}

/** What `execute()` answers: GraphQL's `data` and `errors`, untouched. */
export interface PluginExecutionResult<Data = unknown> {
	readonly data?: Data | null;
	readonly errors?: ReadonlyArray<{
		readonly message: string;
		readonly extensions?: Readonly<Record<string, unknown>>;
	}>;
}

/**
 * What the host's server hands every plugin loader and action. The plugin
 * never imports host code: it reads this from the router context.
 */
export interface PluginHost {
	/** Runs a GraphQL operation as the current viewer, through the host's own API client. */
	execute<
		Data = unknown,
		Variables extends Record<string, unknown> = Record<string, unknown>,
	>(
		operation: string,
		variables?: Variables,
	): Promise<PluginExecutionResult<Data>>;
	/** `null` for an anonymous request (a public page such as unsubscribe). */
	readonly session: PluginSession | null;
	/** The viewer's permissions in the current organisation (all of the host's single tenant). */
	readonly permissions: ReadonlySet<string>;
}

/**
 * The React Router context key plugin loaders read. The host's server sets it
 * once, in its middleware or `getLoadContext`; a route module reads
 * `context.get(pluginHostContext)`.
 */
export const pluginHostContext = createContext<PluginHost>();
