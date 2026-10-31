import type { EventEnvelope } from '@alxia/events';
import { defineChannel } from '@nxgt/redis';
import type { NotificationCreatedPayload } from '@softistx/notifications-contracts';
import { z } from 'zod';

/**
 * What the channel carries: only ids and a kind. The text is never in the
 * message, because it is rendered for the viewer's locale at delivery.
 */
const changeSchema = z.object({
	tenant: z.string().min(1),
	userId: z.string().min(1),
	/** `added`: a notification was created; `read`: unread notifications were marked read. */
	kind: z.enum(['added', 'read']),
	/** The new notification, for `added`. */
	notificationId: z.string().nullable(),
});

export type Change = z.output<typeof changeSchema>;

/** The stream key of one viewer in one tenant. Length-prefixed, so no pair of ids collides. */
export function keyOf(tenant: string, userId: string): string {
	return `${tenant.length}:${tenant}:${userId}`;
}

/**
 * The realtime channel, keyed by tenant and viewer: a stream of one key never
 * sees another tenant's or another user's changes. Wire it in the host's
 * `defineRedis({ channels: notificationsChannels })` (one Redis subscription
 * per process, fan-out across instances), or in `localChannels` for one process.
 */
export const notificationsChannels = {
	notificationsChanged: defineChannel({
		name: 'notifications.changed',
		schema: changeSchema,
		key: (change) => keyOf(change.tenant, change.userId),
	}),
};

/**
 * What the module needs of the bound channel: `redis.channels.notificationsChanged`
 * or `localChannels(...).channels.notificationsChanged` both fit.
 */
export interface RealtimeChannel {
	publish(change: Change): Promise<unknown>;
	stream(key: string): LiveSource<Change>;
}

/**
 * A stream of the channel: `ready()` (`@nxgt/redis` 0.13) resolves once Redis
 * confirmed the `SUBSCRIBE`, so a change published after it is heard.
 */
export type LiveSource<Item> = AsyncIterator<Item> & {
	ready?(): Promise<void>;
};

export const SKIP: unique symbol = Symbol('skip');

/**
 * Turns the changes of `source` into the results of a GraphQL subscription.
 * `map` returns `SKIP` for a change the viewer does not see. With `initial`,
 * the first result is that one, and `source` is already being read while it is
 * computed, so a change that lands meanwhile is not lost. `source.ready()` is
 * awaited before any read or result, so a change published once the first
 * result is out is never lost to the `SUBSCRIBE` still in flight. `return()` ends
 * `source` at once, even while a `next()` waits.
 */
export function liveStream<Item, Result>(
	source: LiveSource<Item>,
	map: (item: Item) => Promise<Result | typeof SKIP>,
	initial?: () => Promise<Result>,
): AsyncIterableIterator<Result> {
	let ahead: Promise<IteratorResult<Item>> | undefined;
	let started = initial === undefined;
	// Starts the subscription now; a failure is surfaced by the first next().
	const ready = source.ready?.();
	ready?.catch(() => undefined);
	let ended = false;
	const iterator: AsyncIterableIterator<Result> = {
		async next() {
			await ready;
			if (ended) return { done: true, value: undefined };
			if (!started && initial) {
				started = true;
				ahead = source.next();
				// The read in flight may fail while `initial` runs: surfaced on the next call.
				ahead.catch(() => undefined);
				return { done: false, value: await initial() };
			}
			for (;;) {
				const step = await (ahead ?? source.next());
				ahead = undefined;
				if (step.done) return { done: true, value: undefined };
				const value = await map(step.value);
				if (value !== SKIP) return { done: false, value };
			}
		},
		async return() {
			ended = true;
			await source.return?.();
			return { done: true, value: undefined };
		},
		async throw(error) {
			ended = true;
			await source.return?.();
			throw error;
		},
		[Symbol.asyncIterator]() {
			return iterator;
		},
	};
	return iterator;
}

/**
 * The module's subscriber of its own `notifications.notification.created`:
 * runs after the write committed, in any process that runs the events relay,
 * and publishes the change for every instance. A failed publish throws, so the
 * event is retried.
 */
export function announceCreated(realtime: RealtimeChannel) {
	return async (
		event: EventEnvelope<NotificationCreatedPayload>,
		context: { readonly tenant: string },
	): Promise<void> => {
		await realtime.publish({
			tenant: context.tenant,
			userId: event.payload.userId,
			kind: 'added',
			notificationId: event.payload.notificationId,
		});
	};
}
