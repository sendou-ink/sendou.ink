import { temporalPolyfillUrl } from "virtual:temporal-polyfill-url";

/**
 * `document.write` is the one way for a script to add another that the parser waits for. The page's modules and
 * hydration data come after it, so all of them find `Temporal` in place. The script removes itself for hydration to
 * find the head as the server rendered it.
 */
const LOAD_IF_MISSING_SCRIPT = `if (!window.Temporal) document.write('<script src="${temporalPolyfillUrl}" onload="this.remove()"><\\/script>');`;

/** Goes in the `<head>` before any other script. */
export function TemporalPolyfill() {
	return <script innerHTML={LOAD_IF_MISSING_SCRIPT} />;
}
