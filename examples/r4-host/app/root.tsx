import { pluginHostContext } from '@softistx/plugin-kit';
import { Links, Meta, Outlet, Scripts, ScrollRestoration } from 'react-router';
import type { Route } from './+types/root';

// The host sets the plugin context once; plugin loaders only read it.
export const middleware: Route.MiddlewareFunction[] = [
	async ({ context }, next) => {
		context.set(pluginHostContext, {
			execute: async () =>
				({ data: { greeting: 'hello from the host' } }) as never,
			session: { userId: 'u1' },
			permissions: new Set(['r4:manage']),
		});
		return next();
	},
];

export function Layout({ children }: { children: React.ReactNode }) {
	return (
		<html lang="en">
			<head>
				<meta charSet="utf-8" />
				<Meta />
				<Links />
			</head>
			<body>
				{children}
				<ScrollRestoration />
				<Scripts />
			</body>
		</html>
	);
}

export default function App() {
	return <Outlet />;
}
