// Vite's `?raw` import, as `loadSdl` uses it; the declaration is local so the
// package does not need `vite/client` types.
declare module '*?raw' {
	const text: string;
	export default text;
}
