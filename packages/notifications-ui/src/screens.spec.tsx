import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { act } from 'react';
import { createRoutesStub } from 'react-router';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Subscribe } from './bell';
import { NotificationsBell } from './bell';
import { VALID_UNSUBSCRIBE_TOKEN } from './mocks';
import * as bellRoute from './routes/bell';
import * as feedRoute from './routes/feed';
import * as preferencesRoute from './routes/preferences';
import * as unsubscribeRoute from './routes/unsubscribe';
import { api, contextOf, fakeHost, seed } from './test/host';

beforeAll(() => api.listen({ onUnhandledRequest: 'error' }));
afterAll(() => api.close());
beforeEach(() => seed());

/** The plugin's real route modules, mounted as a host would, over the mocked API. */
function Host({
	entry,
	host = fakeHost(),
	bell,
}: {
	entry: string;
	host?: ReturnType<typeof fakeHost>;
	bell?: React.ReactNode;
}) {
	const Stub = createRoutesStub(
		[
			{
				path: '/notifications',
				Component: () => bell ?? null,
				children: [],
			},
			{
				path: '/notifications/feed',
				...feedRoute,
				Component: feedRoute.default,
				ErrorBoundary: feedRoute.ErrorBoundary,
			},
			{
				path: '/notifications/preferences',
				...preferencesRoute,
				Component: preferencesRoute.default,
			},
			{
				path: '/notifications/bell',
				loader: bellRoute.loader,
				action: bellRoute.action,
			},
			{
				path: '/notifications/unsubscribe',
				...unsubscribeRoute,
				Component: unsubscribeRoute.default,
			},
		],
		contextOf(host),
	);
	return <Stub initialEntries={[entry]} />;
}

describe('feed screen', () => {
	it('shows the first page, the unread count and loads more from the server', async () => {
		const user = userEvent.setup();
		render(<Host entry="/notifications/feed" />);
		expect(
			await screen.findByText('Invoice 1045 is overdue'),
		).toBeInTheDocument();
		expect(screen.queryByText('Export 25 is ready')).not.toBeInTheDocument();
		await user.click(await screen.findByRole('button', { name: /load more/i }));
		expect(await screen.findByText('Export 25 is ready')).toBeInTheDocument();
	});

	it('marks everything read and links to the settings', async () => {
		const user = userEvent.setup();
		render(<Host entry="/notifications/feed" />);
		await screen.findByText('Invoice 1045 is overdue');
		await user.click(screen.getByRole('button', { name: /mark all as read/i }));
		await waitFor(() =>
			expect(screen.queryByText(/30 new/i)).not.toBeInTheDocument(),
		);
		expect(
			screen.getByRole('link', { name: 'Notification settings' }),
		).toHaveAttribute('href', '/notifications/preferences');
	});

	it('words a failed read with a retry state', async () => {
		const host = fakeHost({
			execute: async () => ({ errors: [{ message: 'down' }] }),
		});
		render(<Host entry="/notifications/feed" host={host} />);
		expect(await screen.findByRole('alert')).toHaveTextContent(
			'The notifications could not be read.',
		);
	});
});

describe('preferences screen', () => {
	it('shows a switch per channel and saves a change', async () => {
		const user = userEvent.setup();
		render(<Host entry="/notifications/preferences" />);
		const comments = await screen.findByRole('group', { name: 'Comments' });
		const email = within(comments).getByRole('switch', { name: 'By email' });
		expect(email).not.toBeChecked();
		await user.click(email);
		await waitFor(() => expect(email).toBeChecked());
		const { store } = await import('./mocks');
		expect(
			store.preferences.find((p) => p.type === 'comment-added')?.email,
		).toBe(true);
	});

	it('locks a mandatory type', async () => {
		render(<Host entry="/notifications/preferences" />);
		const invoices = await screen.findByRole('group', {
			name: 'Overdue invoices',
		});
		expect(
			within(invoices).getByRole('switch', { name: 'In the app' }),
		).toBeDisabled();
		expect(
			within(invoices).getByText(/cannot be turned off/i),
		).toBeInTheDocument();
	});

	it('goes back and says so when a change cannot be saved', async () => {
		const user = userEvent.setup();
		const host = fakeHost();
		const real = host.execute.bind(host);
		render(
			<Host
				entry="/notifications/preferences"
				host={{
					...host,
					execute: (op, vars) =>
						op.includes('mutation SetNotificationPreference')
							? Promise.resolve({ errors: [{ message: 'nope' }] })
							: real(op, vars),
				}}
			/>,
		);
		const comments = await screen.findByRole('group', { name: 'Comments' });
		const email = within(comments).getByRole('switch', { name: 'By email' });
		await user.click(email);
		expect(
			await within(comments).findByText(/could not be saved/i),
		).toBeInTheDocument();
		expect(email).not.toBeChecked();
	});
});

describe('unsubscribe page', () => {
	it('asks for a click, then confirms, with no session', async () => {
		const user = userEvent.setup();
		render(
			<Host
				entry={`/notifications/unsubscribe?token=${VALID_UNSUBSCRIBE_TOKEN}`}
				host={fakeHost({ session: null })}
			/>,
		);
		expect(
			await screen.findByRole('heading', {
				level: 1,
				name: 'Unsubscribe from emails',
			}),
		).toBeInTheDocument();
		await user.click(screen.getByRole('button', { name: 'Unsubscribe' }));
		expect(
			await screen.findByRole('heading', {
				level: 1,
				name: 'You are unsubscribed',
			}),
		).toBeInTheDocument();
	});

	it('explains a link without a token and cannot be submitted', async () => {
		render(
			<Host
				entry="/notifications/unsubscribe"
				host={fakeHost({ session: null })}
			/>,
		);
		expect(await screen.findByRole('alert')).toHaveTextContent(/incomplete/i);
		expect(screen.getByRole('button', { name: 'Unsubscribe' })).toBeDisabled();
	});

	it('words an invalid token', async () => {
		const user = userEvent.setup();
		render(
			<Host
				entry="/notifications/unsubscribe?token=bad"
				host={fakeHost({ session: null })}
			/>,
		);
		await user.click(
			await screen.findByRole('button', { name: 'Unsubscribe' }),
		);
		expect(await screen.findByRole('alert')).toHaveTextContent(
			/expired or is not valid/i,
		);
	});
});

describe('bell', () => {
	/** A subscribe whose events the test pushes by hand. */
	function controlled() {
		const sinks = new Map<string, (data: Record<string, unknown>) => void>();
		const subscribe: Subscribe = (subscription, sink) => {
			sinks.set(subscription.operationName, sink.next);
			return () => sinks.delete(subscription.operationName);
		};
		return {
			subscribe,
			push: (name: string, data: Record<string, unknown>) =>
				act(() => sinks.get(name)?.(data)),
			sinks,
		};
	}

	const bell = (subscribe: Subscribe) => (
		<NotificationsBell
			bellPath="/notifications/bell"
			feedPath="/notifications/feed"
			subscribe={subscribe}
		/>
	);

	it('shows the unread count and follows the live count', async () => {
		const live = controlled();
		render(<Host entry="/notifications" bell={bell(live.subscribe)} />);
		expect(
			await screen.findByRole('button', { name: /Notifications, 30 unread/ }),
		).toBeInTheDocument();
		await live.push('NotificationUnreadCountChanged', {
			notificationUnreadCountChanged: 31,
		});
		expect(
			await screen.findByRole('button', { name: /Notifications, 31 unread/ }),
		).toBeInTheDocument();
	});

	it('adds a notification pushed by the subscription to the list', async () => {
		const user = userEvent.setup();
		const live = controlled();
		render(<Host entry="/notifications" bell={bell(live.subscribe)} />);
		await user.click(
			await screen.findByRole('button', { name: /Notifications, 30 unread/ }),
		);
		await live.push('NotificationAdded', {
			notificationAdded: {
				id: 'n99',
				type: 'comment-added',
				title: 'Just arrived',
				body: null,
				link: null,
				readAt: null,
				createdAt: new Date().toISOString(),
			},
		});
		expect(await screen.findByText('Just arrived')).toBeInTheDocument();
	});

	it('stops its subscriptions when it unmounts', async () => {
		const live = controlled();
		const { unmount } = render(
			<Host entry="/notifications" bell={bell(live.subscribe)} />,
		);
		await screen.findByRole('button', { name: /Notifications, 30 unread/ });
		expect(live.sinks.size).toBe(2);
		unmount();
		expect(live.sinks.size).toBe(0);
	});

	it('does not break the page when the API is down', async () => {
		const live = controlled();
		const host = fakeHost({
			execute: async () => ({ errors: [{ message: 'down' }] }),
		});
		render(
			<Host entry="/notifications" host={host} bell={bell(live.subscribe)} />,
		);
		expect(
			await screen.findByRole('button', { name: 'Notifications' }),
		).toBeInTheDocument();
	});
});
