import { defineMigration } from '@nxgt/mongo/migrations';
import { deliveries, items, preferences } from './collections';

/**
 * Migration ids are `notifications.NNNN-slug` (plan §2.7); `@nxgt/mongo`
 * refuses a `/` in an id.
 */
export const migrations = [
	defineMigration({
		id: 'notifications.0001-indexes',
		// An index build cannot run in a transaction; creating the same index twice is a no-op.
		transaction: false,
		async up({ db }) {
			for (const def of [items, preferences]) {
				await db.collection(def.name).createIndexes([...def.indexes]);
			}
		},
	}),
	defineMigration({
		id: 'notifications.0002-deliveries-indexes',
		transaction: false,
		async up({ db }) {
			await db
				.collection(deliveries.name)
				.createIndexes([...deliveries.indexes]);
		},
	}),
];
