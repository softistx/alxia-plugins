import { index, type RouteConfig, route } from '@react-router/dev/routes';
import { pluginRoute } from '@softistx/plugin-kit/routes';

export default [
	index('routes/home.tsx'),
	// The plugin's route module comes from node_modules, as compiled ESM.
	route('plugin/feed', pluginRoute('@example/r4-plugin-ui/routes/feed')),
] satisfies RouteConfig;
