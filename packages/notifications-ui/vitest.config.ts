import { defineConfig } from 'vitest/config';

export default defineConfig({
	test: {
		environment: 'jsdom',
		include: ['src/**/*.spec.{ts,tsx}'],
		setupFiles: ['src/test/setup.ts'],
		css: false,
		// One copy of `graphql`: Vite resolves its ESM build, and a package left
		// external would load the CommonJS one ("another module or realm").
		server: { deps: { inline: ['@nxgt/msw-graphql'] } },
	},
});
