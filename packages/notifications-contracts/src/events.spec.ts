import { describe, expect, test } from 'bun:test';
import { NOTIFICATION_CREATED, notificationCreated } from './events';

describe('notifications.notification.created', () => {
	const event = notificationCreated({
		notificationId: '65f000000000000000000001',
		userId: '65f000000000000000000002',
		type: 'invoice-overdue',
		createdAt: '2026-10-31T12:00:00.000Z',
	});

	test('is a valid event type with a JSON payload', () => {
		expect(NOTIFICATION_CREATED).toMatch(/^[a-z]+\.[a-z]+\.[a-z]+$/);
		expect(JSON.parse(JSON.stringify(event.payload))).toEqual(event.payload);
	});

	test('has the notification as its aggregate', () => {
		expect(event.aggregate).toEqual({
			type: 'notification',
			id: '65f000000000000000000001',
		});
	});
});
