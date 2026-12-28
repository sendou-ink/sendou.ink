/** What the server render setup hangs on the request for the app shell to read while rendering. */
import type { i18n } from "i18next";

declare module "@solidjs/web" {
	interface RequestEventLocals {
		/** The request's i18next instance (language detected by the i18n middleware). */
		i18n?: i18n;
		/** Translation namespaces of the matched routes, the page preloads the in-game name modules among them. */
		i18nNamespaces?: string[];
	}
}
