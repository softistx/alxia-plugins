import { GraphQLError } from 'graphql';

/** The error codes the module declares (`codes`), also the messages of the GraphQL errors. */
export const CODES = [
	'notifications.errors.unknown-type',
	'notifications.errors.mandatory-type',
	'notifications.errors.unknown-template',
	'notifications.errors.invalid-cursor',
	'notifications.errors.invalid-input',
	'notifications.errors.invalid-unsubscribe',
	'notifications.errors.realtime-disabled',
] as const;

export type NotificationsErrorCode = (typeof CODES)[number];

/** A refusal of the module: a `code` the host translates, and nothing else. */
export class NotificationsError extends Error {
	override readonly name = 'NotificationsError';
	constructor(
		readonly code: NotificationsErrorCode,
		readonly params: Readonly<Record<string, string>> = {},
	) {
		super(code);
	}
}

/** The GraphQL error a resolver throws for a `NotificationsError`. */
export function toGraphqlError(error: NotificationsError): GraphQLError {
	return new GraphQLError(error.code, {
		extensions: { code: error.code, params: error.params },
		originalError: error,
	});
}
