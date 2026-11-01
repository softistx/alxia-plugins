import { MongoMemoryReplSet } from 'mongodb-memory-server-core';

/**
 * An in-memory MongoDB as a single-node replica set. Transactions (and so the
 * event outbox) need a replica set; a standalone server refuses them.
 *
 * Starting one takes seconds. A spec file with several hosts starts it once,
 * passes it as `replSet` and stops it itself in `afterAll`.
 */
export function startReplSet(): Promise<MongoMemoryReplSet> {
	return MongoMemoryReplSet.create({
		replSet: { count: 1, storageEngine: 'wiredTiger' },
	});
}
