import { createClient } from 'graphql-sse';

/** One subscription the bell starts: its name and document. */
export interface Subscription {
	readonly operationName: string;
	readonly query: string;
}

export interface Sink {
	next(data: Record<string, unknown>): void;
	error?(error: unknown): void;
}

/** Starts a subscription; the returned function stops it. */
export type Subscribe = (subscription: Subscription, sink: Sink) => () => void;

/**
 * GraphQL over server-sent events to the host's subscription route
 * (`@alxia/react-router/subscription`). One distinct connection per
 * subscription, as that proxy expects; the browser never holds a token.
 */
export function createSseSubscribe(url: string): Subscribe {
	const client = createClient({ url, singleConnection: false });
	return (subscription, sink) =>
		client.subscribe(
			{ query: subscription.query, operationName: subscription.operationName },
			{
				next: (result) => {
					if (result.data) sink.next(result.data);
				},
				error: (error) => sink.error?.(error),
				complete: () => {},
			},
		);
}
