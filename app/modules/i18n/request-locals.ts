/** What the server render setup hangs on the request for the app shell to read while rendering. */
import type { i18n } from "i18next";
import type { GameNamespace } from "./config";

declare module "@solidjs/web" {
	interface RequestEventLocals {
		/** The request's i18next instance (language detected by the i18n middleware). */
		i18n?: i18n;
		/** In-game names the document preloads the modules of. */
		preloadedGameNamespaces?: GameNamespace[];
	}
}
