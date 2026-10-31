import type { MockState } from '@nxgt/msw-graphql';
import type { RequestHandler } from 'msw';
import type { Locale, UiPlugin } from './plugin';

/** A key a plugin tried to put where the host already has one. */
export class LocaleCollisionError extends Error {
	override readonly name = 'LocaleCollisionError';
	constructor(
		readonly locale: Locale,
		readonly namespace: string,
		readonly keys: readonly string[],
	) {
		super(
			`plugin "${namespace}" collides with the host's ${locale} translations at: ${keys.join(', ')}`,
		);
	}
}

type Messages = Record<string, unknown>;

function isRecord(value: unknown): value is Messages {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Every leaf path of a message tree, `a.b.c`. */
function leaves(tree: Messages, prefix = ''): string[] {
	return Object.entries(tree).flatMap(([key, value]) =>
		isRecord(value) ? leaves(value, `${prefix}${key}.`) : [`${prefix}${key}`],
	);
}

/**
 * The host's messages for one locale with each plugin's spread under its
 * namespace: `{ ...host, [plugin.name]: plugin.locales[locale] }`.
 *
 * Throws a `LocaleCollisionError` when the host already has the namespace, or
 * two plugins share one: a plugin never overwrites host text silently. Run it
 * in a test of the host's i18n setup and the collision fails the suite.
 */
export function mergeLocales(
	locale: Locale,
	host: Messages,
	plugins: ReadonlyArray<UiPlugin>,
): Messages {
	const merged: Messages = { ...host };
	for (const plugin of plugins) {
		const messages = plugin.locales[locale];
		if (!messages) continue;
		if (plugin.name in merged) {
			const existing = merged[plugin.name];
			const taken = isRecord(existing)
				? leaves(messages).filter((key) => leaves(existing).includes(key))
				: [];
			throw new LocaleCollisionError(
				locale,
				plugin.name,
				taken.length > 0 ? taken : [plugin.name],
			);
		}
		merged[plugin.name] = messages;
	}
	return merged;
}

/** The handlers of every plugin that has mocks, in plugin order, for `setupWorker(...)`. */
export function mergeMockHandlers(
	plugins: ReadonlyArray<UiPlugin>,
): RequestHandler[] {
	return plugins.flatMap((plugin) => [...(plugin.mocks?.handlers ?? [])]);
}

/** Runs every plugin's `seed` against the shared mock state, in plugin order. */
export function seedMocks(
	plugins: ReadonlyArray<UiPlugin>,
	db: MockState,
): void {
	for (const plugin of plugins) plugin.mocks?.seed?.(db);
}
