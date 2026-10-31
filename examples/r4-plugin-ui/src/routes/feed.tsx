import { pluginHostContext } from '@softistx/plugin-kit';
import { type LoaderFunctionArgs, useLoaderData } from 'react-router';

/** A plugin route module: a plain file whose loader reads the host context. */
export async function loader({ context }: LoaderFunctionArgs) {
	const host = context.get(pluginHostContext);
	const result = await host.execute<{ greeting: string }>('{ greeting }');
	return {
		greeting: result.data?.greeting ?? '',
		user: host.session?.userId ?? null,
		canManage: host.permissions.has('r4:manage'),
	};
}

export default function Feed() {
	const data = useLoaderData<typeof loader>();
	return (
		<section>
			<h1 data-testid="plugin-route">Plugin route: {data.greeting}</h1>
			<p>
				viewer {data.user}, manage {String(data.canManage)}
			</p>
		</section>
	);
}
