/** biome-ignore-all lint/suspicious/noConsole: CLI script output */

// checks the stylesheets for the mistakes of RULES, each of them a bug that has reached users (mostly
// Safari), run by `pnpm run checks`

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import postcss, { type Declaration } from "postcss";

/** Another directory is only given by the test of this script. */
const ROOT_DIR = path.resolve(
	process.argv[2] ?? path.join(import.meta.dirname, ".."),
);

const VENDOR_PREFIX_REGEX = /^-(webkit|moz|ms|o)-/;
/** Work in every browser we support, or only exist with a prefix. */
const ALLOWED_VENDOR_PROPERTIES = new Set([
	"-moz-appearance",
	"-moz-osx-font-smoothing",
	"-webkit-appearance",
	"-webkit-background-clip",
	"-webkit-box-orient",
	"-webkit-font-smoothing",
	"-webkit-line-clamp",
	"-webkit-tap-highlight-color",
	"-webkit-text-fill-color",
	"-webkit-text-size-adjust",
	"-webkit-touch-callout",
	"-webkit-user-select",
]);

const ANCHOR_POSITIONING_REGEX =
	/^(position-(try(-\w+)*|area|anchor|visibility)|anchor-(name|scope))$/;

const RULES: Array<{
	message: string;
	isBroken: (declaration: Declaration) => boolean;
}> = [
	{
		message:
			"CSS anchor positioning freezes popovers on iOS, use the floating layer of `app/components/elements` (docs: overlays.mdx)",
		isBroken: ({ prop }) => ANCHOR_POSITIONING_REGEX.test(prop),
	},
	{
		message:
			"a vendor prefixed property does nothing in the other browsers, use the standard one (or add it to ALLOWED_VENDOR_PROPERTIES)",
		isBroken: ({ prop }) =>
			VENDOR_PREFIX_REGEX.test(prop) && !ALLOWED_VENDOR_PROPERTIES.has(prop),
	},
	{
		message:
			"`content-visibility: auto` without a `min-block-size` in the same rule makes the page jump while scrolling",
		isBroken: (declaration) =>
			declaration.prop === "content-visibility" &&
			declaration.value === "auto" &&
			!siblingValue(declaration, "min-block-size"),
	},
	{
		message:
			"`--layout-nav-height` leaves out the safe area of phones, the bottom nav is `--mobile-nav-height` tall",
		isBroken: ({ prop, value }) =>
			/^(bottom|inset(-block(-end)?)?)$/.test(prop) &&
			value.includes("--layout-nav-height"),
	},
	{
		message:
			"a sticky element sticks under the top nav, whose height varies: use `top: var(--layout-sticky-top)` (or `0` inside a scroll container)",
		isBroken: (declaration) =>
			declaration.prop === "top" &&
			siblingValue(declaration, "position") === "sticky" &&
			/^[1-9][\d.]*(px|rem|em)$|--layout-nav-height/.test(declaration.value),
	},
	{
		message:
			"the bright success and warning colors are unreadable on light mode's surfaces, use `--color-fg-success` / `--color-fg-warning` (on images and overlays: `--color-success-on-dark`)",
		isBroken: ({ prop, value }) =>
			prop === "color" && /^var\(--color-(success|warning)\)$/.test(value),
	},
];

const files = trackedStylesheets();
const problems: string[] = [];

for (const file of files) {
	const source = fs.readFileSync(path.join(ROOT_DIR, file), "utf8");
	postcss.parse(source, { from: file }).walkDecls((declaration) => {
		for (const rule of RULES) {
			if (!rule.isBroken(declaration)) continue;

			problems.push(
				`${file}:${declaration.source?.start?.line} ${declaration.prop}: ${declaration.value}\n  ${rule.message}`,
			);
		}
	});
}

if (problems.length > 0) {
	console.error(`${problems.length} CSS problems:\n${problems.join("\n")}`);
	process.exit(1);
}
console.log(`css rules ok (${files.length} stylesheets)`);

/** Value of another property set in the same block. */
function siblingValue(declaration: Declaration, prop: string) {
	const sibling = declaration.parent?.nodes.find(
		(node) => node.type === "decl" && node.prop === prop,
	);

	return sibling?.type === "decl" ? sibling.value : undefined;
}

function trackedStylesheets() {
	return execFileSync(
		"git",
		["ls-files", "--cached", "--others", "--exclude-standard", "app/*.css"],
		{ cwd: ROOT_DIR, encoding: "utf8" },
	)
		.split("\n")
		.filter((file) => file && fs.existsSync(path.join(ROOT_DIR, file)));
}
