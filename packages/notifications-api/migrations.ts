import { defineMigration } from '@nxgt/mongo/migrations';
import { items, preferences } from './collections';

/**
 * Migration ids are `notifications.NNNN-slug`: `@nxgt/mongo` refuses a `/` in
 * an id, so the plan's `<plugin>/NNNN-slug` is spelled with a dot.
 */
export const migrations = [
	defineMigration({
		id: 'notifications.0001-indexes',
		// An index build cannot run in a transaction; creating the same index twice is a no-op.
		transaction: false,
		async up({ db }) {
			for (const def of [items, preferences]) {
				await db.collection(def.name).createIndexes(
					def.indexes.map(({ key, ...options }) => ({
						key,
						...options,
					})) as never,
				);
			}
		},
	}),
];
