/** What the compiled-translations build (`vite-i18n-plugin.ts`) tells the server. */
declare module "virtual:i18n-build" {
	export const buildInfo: {
		/** Whether the client was compiled per site language (production builds), otherwise the page carries a catalog. */
		compiled: boolean;
		/** File names of the client chunks under `assets/` that have a copy per site language in `assets/<language>/`. */
		localizedChunks: string[];
		/** URL of each in-game name module by game language and namespace. */
		gameModuleUrls: Record<string, Record<string, string>>;
		/** URL of the client chunk of each date-fns locale, by its date-fns name (`de`, `zh-CN`…). */
		dateFnsLocaleUrls: Record<string, string>;
	};
}
