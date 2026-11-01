import type { EngineMongo, EngineScope } from './types';

type Row = Parameters<
	EngineMongo['db']['notifications_deliveries']['create']
>[0];

/** A param when it is a string. */
export function text(
	params: Readonly<Record<string, string | number | boolean | null>>,
	key: string,
): string | undefined {
	const value = params[key];
	return typeof value === 'string' ? value : undefined;
}

/**
 * Writes a delivery row; `false` when the same delivery was already logged.
 * Looked up first, never caught from the unique index: a duplicate-key error
 * aborts the events transaction, so a real conflict must throw and the event
 * retry.
 */
export async function record(scope: EngineScope, row: Row): Promise<boolean> {
	const logged = await scope.mongo.db.notifications_deliveries.findFirst({
		userId: row.userId,
		type: row.type,
		eventId: row.eventId,
		channel: row.channel,
	});
	if (logged) return false;
	await scope.mongo.db.notifications_deliveries.create(row);
	return true;
}

/** Logs an in-app delivery or a skip; an existing row is left as it is. */
export async function log(scope: EngineScope, row: Row): Promise<void> {
	await record(scope, row);
}
