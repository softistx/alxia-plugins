import { defineCollection, id } from '@nxgt/mongo';
import { z } from 'zod';

/** One in-app notification of one user. */
export const items = defineCollection({
	name: 'notifications_items',
	schema: z.object({
		_id: id(),
		userId: z.string().min(1),
		/** The `NotificationType.key`. */
		type: z.string().min(1),
		/** What the notification is about, for idempotency: the event id, or any key the caller owns. */
		eventId: z.string().min(1),
		/** The texts' key prefix: `<templateKey>.title` and `<templateKey>.body`. */
		templateKey: z.string().min(1),
		params: z.record(
			z.string(),
			z.union([z.string(), z.number(), z.boolean(), z.null()]),
		),
		/** The text rendered when the item was created: the fallback when the template is gone. */
		text: z.object({ title: z.string(), body: z.string().nullable() }),
		link: z.string().nullable().default(null),
		readAt: z.date().nullable().default(null),
	}),
	timestamps: { updatedAt: false },
	indexes: [
		{
			key: { userId: 1, type: 1, eventId: 1 },
			unique: true,
			name: 'notifications_items_once',
		},
		{ key: { userId: 1, _id: -1 }, name: 'notifications_items_feed' },
		{ key: { userId: 1, readAt: 1 }, name: 'notifications_items_unread' },
	],
});

/** A user's choice of channels for one notification type. */
export const preferences = defineCollection({
	name: 'notifications_preferences',
	schema: z.object({
		_id: id(),
		userId: z.string().min(1),
		type: z.string().min(1),
		inApp: z.boolean(),
		email: z.boolean(),
	}),
	timestamps: true,
	indexes: [
		{
			key: { userId: 1, type: 1 },
			unique: true,
			name: 'notifications_preferences_once',
		},
	],
});
