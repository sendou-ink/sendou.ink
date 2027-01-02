/**
 * Serves the Temporal polyfill as a classic script of its own, which the page loads only in a browser without
 * Temporal (`app/components/TemporalPolyfill.tsx`). The package's script is not minified and Vite leaves scripts
 * imported with `?url` as they are, so it is minified here.
 */
import { createHash } from "node:crypto";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { minifySync, type Plugin } from "vite";

const URL_MODULE_ID = "virtual:temporal-polyfill-url";
/** The package exports only the module next to it. */
const SCRIPT_PATH = fileURLToPath(
	new URL("global.js", import.meta.resolve("temporal-polyfill/global")),
);

export function temporalPolyfill(): Plugin {
	const source = minifySync("global.js", fs.readFileSync(SCRIPT_PATH, "utf8"), {
		module: false,
	}).code;
	const hash = createHash("sha256").update(source).digest("hex").slice(0, 8);
	const fileName = `assets/temporal-polyfill-${hash}.js`;

	return {
		name: "temporal-polyfill",
		resolveId(id) {
			return id === URL_MODULE_ID ? `\0${URL_MODULE_ID}` : null;
		},
		load(id) {
			return id === `\0${URL_MODULE_ID}`
				? `export const temporalPolyfillUrl = ${JSON.stringify(`/${fileName}`)};`
				: null;
		},
		generateBundle() {
			if (this.environment.config.consumer !== "client") return;

			this.emitFile({ type: "asset", fileName, source });
		},
		configureServer(server) {
			server.middlewares.use(`/${fileName}`, (_req, res) => {
				res.setHeader("Content-Type", "text/javascript");
				res.end(source);
			});
		},
	};
}
