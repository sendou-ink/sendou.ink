/**
 * Parity sweep between the React build (the commit before the cutover, e.g. `scripts/perf`'s `REACT_REF` in a
 * worktree) and the Solid build: loads each URL in both apps as the
 * same viewer at the same viewport, normalizes the DOM (framework markers, generated ids, hashed asset
 * URLs, dev-only UI) and diffs it, and diffs full-page screenshots pixel by pixel. The Solid router's link
 * state (`data-active`, `aria-current="page"`) and link options (`noscroll`, `replace`, `state`,
 * `preload`) on anchors count as framework markers; their styling effect still shows in the pixels. Also
 * accepted: `xmlns` on `<svg>`, React 19's image preload links, form controls compared by their live value
 * and checked state (React also writes them as attributes on the client) and style numbers rounded to 2 decimals.
 *
 * node scripts/migration/parity.ts --react=http://localhost:5198 --solid=http://localhost:5199 \
 *   [--out=dir] [--viewers=anon,admin] [--viewports=desktop,mobile] [--concurrency=4] [--only=<regex>] \
 *   [--urls=scripts/migration/urls.txt] /builds /builds/splattershot ...
 *
 * The full URL list is `urls.txt` (format in `url-list.ts`); the differences it accepts are in `ACCEPTED-DIFFS.md`.
 *
 * Both apps must read the same database. `admin` (or `user:<id>`) logs in through `/dev/log-in-as` (dev servers only).
 * Exits 1 when any page differs. Writes `<out>/<case>/{react,solid}.html`, `.png`, `diff.png`, `dom.diff`.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { type Browser, chromium, type Page } from "@playwright/test";
import sharp from "sharp";
import { runPool, sweepCases, type Viewport } from "./url-list.ts";

const ADMIN_ID = 274;
const VIEWPORTS = {
	desktop: { width: 1440, height: 900 },
	mobile: { width: 390, height: 844 },
} as const;
/** Allowed share of differing pixels before a screenshot counts as different (anti-aliasing noise). */
const PIXEL_TOLERANCE = 0.0005;

/** Requests in flight per page, for `waitForQuietNetwork`. */
const networkActivity = new WeakMap<
	Page,
	{ inflight: number; lastActivityAt: number }
>();

const args = parseArgs(process.argv.slice(2));
const outDir = path.resolve(args.out ?? "parity-output");
fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch();
const results: Array<{
	name: string;
	domDiffLines: number;
	pixelShare: number;
}> = [];

await runPool(args.cases, args.concurrency, async (sweepCase) => {
	const { url, viewer, viewport: viewportName } = sweepCase;
	const name = `${viewer}-${viewportName}-${url.replace(/[^a-z0-9]+/gi, "_")}`;
	const caseDir = path.join(outDir, name);
	fs.mkdirSync(caseDir, { recursive: true });

	let react: Awaited<ReturnType<typeof capture>>;
	let solid: Awaited<ReturnType<typeof capture>>;
	try {
		react = await capture(browser, args.react, url, viewer, viewportName);
		solid = await capture(browser, args.solid, url, viewer, viewportName);
	} catch (error) {
		results.push({ name, domDiffLines: Number.NaN, pixelShare: 1 });
		// biome-ignore lint/suspicious/noConsole: CLI output
		console.log(`ERROR ${name}: ${String(error).split("\n")[0]}`);
		return;
	}

	fs.writeFileSync(path.join(caseDir, "react.html"), react.dom);
	fs.writeFileSync(path.join(caseDir, "solid.html"), solid.dom);
	fs.writeFileSync(path.join(caseDir, "react.png"), react.screenshot);
	fs.writeFileSync(path.join(caseDir, "solid.png"), solid.screenshot);
	fs.writeFileSync(
		path.join(caseDir, "console.txt"),
		["# react", ...react.console, "# solid", ...solid.console].join("\n"),
	);

	const domDiff = diffFiles(
		path.join(caseDir, "react.html"),
		path.join(caseDir, "solid.html"),
	);
	fs.writeFileSync(path.join(caseDir, "dom.diff"), domDiff);
	const pixelShare = await diffImages(
		react.screenshot,
		solid.screenshot,
		path.join(caseDir, "diff.png"),
	);

	const domDiffLines = domDiff
		.split("\n")
		.filter((line) => /^[<>]/.test(line)).length;
	results.push({ name, domDiffLines, pixelShare });
	// biome-ignore lint/suspicious/noConsole: CLI output
	console.log(
		`${domDiffLines === 0 && pixelShare <= PIXEL_TOLERANCE ? "SAME" : "DIFF"} ${name}: dom ${domDiffLines} lines, pixels ${(pixelShare * 100).toFixed(3)}%`,
	);
});

await browser.close();

const failed = results.filter(
	(result) => result.domDiffLines !== 0 || result.pixelShare > PIXEL_TOLERANCE,
);
// biome-ignore lint/suspicious/noConsole: CLI output
console.log(
	`\n${results.length - failed.length}/${results.length} identical, output in ${outDir}`,
);
process.exit(failed.length > 0 ? 1 : 0);

async function capture(
	chromiumBrowser: Browser,
	base: string,
	url: string,
	viewer: string,
	viewportName: keyof typeof VIEWPORTS,
) {
	const context = await chromiumBrowser.newContext({
		viewport: VIEWPORTS[viewportName],
		ignoreHTTPSErrors: true,
		reducedMotion: "reduce",
		timezoneId: "Europe/Helsinki",
		locale: "en-US",
	});
	const page = await context.newPage();
	const consoleLines: string[] = [];
	page.on("console", (message) =>
		consoleLines.push(`[${message.type()}] ${message.text()}`),
	);
	page.on("pageerror", (error) => consoleLines.push(`[pageerror] ${error}`));
	trackNetwork(page);

	if (viewer === "admin" || viewer.startsWith("user:")) {
		const userId = viewer === "admin" ? ADMIN_ID : viewer.slice("user:".length);
		await page.goto(
			`${base}/dev/log-in-as?userId=${userId}&returnTo=${encodeURIComponent(url)}`,
		);
	} else {
		await page.goto(`${base}${url}`);
	}
	try {
		await settleThroughNavigations(page);
		if (consoleLines.some((line) => line.includes("Outdated Optimize Dep"))) {
			consoleLines.length = 0;
			await page.reload();
			await settleThroughNavigations(page);
		}

		const dom = await page.evaluate(normalizedDom);
		const screenshot = await page.screenshot({
			fullPage: true,
			animations: "disabled",
			caret: "hide",
		});

		return { dom, screenshot, console: consoleLines };
	} finally {
		await context.close();
	}
}

/** A page that navigates on its own after loading (a client redirect) is settled again at its destination. */
async function settleThroughNavigations(page: Page) {
	for (let attempt = 1; ; attempt++) {
		try {
			await settle(page);
			return;
		} catch (error) {
			if (attempt >= 3 || !String(error).includes("context was destroyed")) {
				throw error;
			}
		}
	}
}

async function settle(page: Page) {
	// a request that never ends (map tiles, a stuck server function) is the diagnostics sweep's to report
	await page
		.waitForLoadState("networkidle", { timeout: 20_000 })
		.catch(() => {});
	await page.addStyleTag({
		content:
			"*, *::before, *::after { transition: none !important; animation: none !important; caret-color: transparent !important; } [data-dev-toolbar], #nprogress { display: none !important; }",
	});
	await page.evaluate(() => document.fonts.ready);
	await loadLazyImages(page);
	// what scrolling into view started (the footer's patrons list) and client-side loading (`aria-busy`)
	await waitForQuietNetwork(page);
	await page
		.waitForFunction(() => !document.querySelector('[aria-busy="true"]'), {
			timeout: 5000,
		})
		.catch(() => {});
	// 3D trophies render one by one into a canvas that is then swapped for its snapshot image
	await page
		.waitForFunction(
			() =>
				!document.querySelector(
					'canvas[class*="_trophy_"]:not([class*="_instant_"]), div[class*="_trophy_"]',
				),
			{ timeout: 20_000 },
		)
		.catch(() => {});
	await page.waitForTimeout(300);
}

/** Counts the page's requests in flight, for {@link waitForQuietNetwork}. */
function trackNetwork(page: Page) {
	const activity = { inflight: 0, lastActivityAt: Date.now() };
	networkActivity.set(page, activity);
	const done = () => {
		activity.inflight = Math.max(0, activity.inflight - 1);
		activity.lastActivityAt = Date.now();
	};
	page.on("request", () => {
		activity.inflight++;
		activity.lastActivityAt = Date.now();
	});
	page.on("requestfinished", done);
	page.on("requestfailed", done);
}

/** Waits (up to 10 s) until no request has been in flight for 500 ms. Long-lived streams (SSE) are not waited for. */
async function waitForQuietNetwork(page: Page) {
	const activity = networkActivity.get(page);
	if (!activity) return;
	const deadline = Date.now() + 10_000;
	while (Date.now() < deadline) {
		if (activity.inflight <= 1 && Date.now() - activity.lastActivityAt > 500) {
			return;
		}
		await page.waitForTimeout(100);
	}
}

/** Scrolls through the page so lazy images load, then waits (up to a few seconds) for the rendered ones. */
async function loadLazyImages(page: Page) {
	await page.evaluate(async () => {
		for (let y = 0; y < document.body.scrollHeight; y += window.innerHeight) {
			window.scrollTo(0, y);
			await new Promise((resolve) => setTimeout(resolve, 50));
		}
		// the footer's patrons list loads once its marquee is scrolled into view
		document.querySelector('[class*="_marquee_"]')?.scrollIntoView();
		await new Promise((resolve) => setTimeout(resolve, 300));
		// back up in two steps: the mobile header hidden while scrolling down shows again after scrolling up
		window.scrollTo(0, 400);
		await new Promise((resolve) => setTimeout(resolve, 100));
		window.scrollTo(0, 0);
		await new Promise((resolve) => setTimeout(resolve, 300));
		const pending = [...document.images].filter(
			(image) => !image.complete && image.getClientRects().length > 0,
		);
		await Promise.race([
			Promise.all(
				pending.map(
					(image) =>
						new Promise((resolve) => {
							image.addEventListener("load", resolve, { once: true });
							image.addEventListener("error", resolve, { once: true });
						}),
				),
			),
			new Promise((resolve) => setTimeout(resolve, 5000)),
		]);
	});
}

/** Runs in the page: the DOM as indented HTML with framework-specific noise removed. */
function normalizedDom() {
	const ROUTER_ANCHOR_ATTRIBUTES = new Set([
		"data-active",
		"noscroll",
		"replace",
		"state",
		"preload",
	]);
	const FRAMEWORK_ATTRIBUTES = new Set([
		"_hk",
		"data-discover",
		"data-hydrated",
		"data-i18n-namespaces",
		"data-hk",
	]);
	const ID_REFERENCE_ATTRIBUTES = [
		"id",
		"for",
		"aria-labelledby",
		"aria-describedby",
		"aria-controls",
		"aria-owns",
		"aria-activedescendant",
		"name",
		"popovertarget",
		"commandfor",
		"anchor",
		"list",
		"form",
	];

	const root = document.documentElement.cloneNode(true) as HTMLElement;
	// what a form control shows is its live value: React also writes a client-rendered control's `value` /
	// `checked` as attributes, Solid sets only the properties
	const liveControls = document.querySelectorAll("input, textarea, select");
	const clonedControls = root.querySelectorAll("input, textarea, select");
	for (const [index, live] of liveControls.entries()) {
		const cloned = clonedControls[index];
		if (live instanceof HTMLInputElement) {
			if (live.type === "checkbox" || live.type === "radio") {
				cloned.toggleAttribute("checked", live.checked);
			} else if (live.type !== "file") {
				cloned.setAttribute("value", live.value);
			}
		} else if (live instanceof HTMLTextAreaElement) {
			cloned.textContent = live.value;
		}
	}
	// after a client navigation React inserts the meta tags a page adds after the other head elements
	const head = root.querySelector("head");
	if (head) {
		const metaKey = (meta: Element) =>
			["charset", "name", "property", "content"]
				.map((attribute) => meta.getAttribute(attribute) ?? "")
				.join("|");
		const metas = [...head.querySelectorAll(":scope > meta")];
		for (const meta of metas.sort((a, b) =>
			metaKey(a).localeCompare(metaKey(b)),
		)) {
			head.append(meta);
		}
	}
	// the hidden forms `FormWithConfirm` portals to the body: Solid's portals mount in reverse order
	const body = root.querySelector("body");
	if (body) {
		const hiddenForms = [...body.children].filter(
			(child) => child.tagName === "FORM" && child.classList.contains("hidden"),
		);
		const formKey = (form: Element) =>
			`${form.getAttribute("action")}?${[...form.querySelectorAll("input")]
				.map((input) => `${input.name}=${input.value}`)
				.join("&")}`;
		for (const form of hiddenForms.sort((a, b) =>
			formKey(a).localeCompare(formKey(b)),
		)) {
			body.append(form);
		}
	}
	// React preloads the always loaded translation JSONs, the Solid client has its translations compiled in;
	// React 19 also hints the page's images with preload links
	for (const element of root.querySelectorAll(
		'script, style, link[rel=modulepreload], link[rel=stylesheet], link[rel=preload][as=style], link[rel=preload][as=fetch][href^="/locales/"], link[rel=preload][as=image], vite-error-overlay, [data-dev-toolbar], #nprogress',
	)) {
		element.remove();
	}

	const generatedIds = new Map<string, string>();
	const isGeneratedId = (value: string) =>
		/^(_?\d+-?\d*$|[a-z0-9]{1,3}-\d+$)/.test(value);
	// React's useId (`_R_…_`, `«…»`, `:r…:`) and Solid's createUniqueId (the render's id prefix followed by a
	// hydration key, `cl-N` for one created on the client), also inside a longer id such as `chip-radio-<id>-AVERAGE`
	const EMBEDDED_ID =
		/\bcl-\d+|_[rR]_[0-9A-Za-z]+_|«[^»]*»|:r[0-9a-z]*:|(?<![0-9A-Za-z])(?=[0-9a-z]{0,40}\d)(?=[0-9a-z]{0,40}[a-z])[0-9a-z]{8,}[0-9A-Za-z]*/g;
	const token = (raw: string) => {
		let mapped = generatedIds.get(raw);
		if (!mapped) {
			mapped = `gen-${generatedIds.size + 1}`;
			generatedIds.set(raw, mapped);
		}
		return mapped;
	};
	// dnd-kit numbers its accessibility nodes (`DndDescribedBy-0`), the Solid sortable takes a unique id
	const DND_KIT_ID = /^(Dnd(?:DescribedBy|LiveRegion)-)(.+)$/;
	const mapId = (value: string) => {
		const dndKitId = value.match(DND_KIT_ID);
		if (dndKitId) return `${dndKitId[1]}${token(dndKitId[2])}`;

		return isGeneratedId(value)
			? token(value)
			: value.replace(EMBEDDED_ID, token);
	};

	// React splits an interpolated text into several text nodes (with marker comments between them on the server)
	const comments = document.createTreeWalker(root, NodeFilter.SHOW_COMMENT);
	const commentNodes: Node[] = [];
	while (comments.nextNode()) commentNodes.push(comments.currentNode);
	for (const comment of commentNodes) comment.parentNode?.removeChild(comment);
	root.normalize();

	const lines: string[] = [];
	const visit = (node: Node, depth: number) => {
		const indent = "  ".repeat(depth);
		if (node.nodeType === Node.TEXT_NODE) {
			const text = (node.textContent ?? "").replace(/\s+/g, " ").trim();
			if (text) lines.push(`${indent}${text}`);
			return;
		}
		if (node.nodeType !== Node.ELEMENT_NODE) return;

		const element = node as Element;
		const attributes = [...element.attributes]
			.filter((attribute) => !FRAMEWORK_ATTRIBUTES.has(attribute.name))
			// an svg Solid creates on the client is namespaced without the attribute
			.filter(
				(attribute) =>
					!(element.tagName === "svg" && attribute.name.startsWith("xmlns")),
			)
			.filter(
				(attribute) =>
					!(
						element.tagName === "INPUT" &&
						attribute.name === "value" &&
						attribute.value === ""
					),
			)
			.filter(
				(attribute) =>
					element.tagName !== "A" ||
					!(
						ROUTER_ANCHOR_ATTRIBUTES.has(attribute.name) ||
						// `false` is how a Solid link opts out of the router's, the same as none
						(attribute.name === "aria-current" &&
							(attribute.value === "page" || attribute.value === "false"))
					),
			)
			.map((attribute) => {
				let value = attribute.value;
				if (ID_REFERENCE_ATTRIBUTES.includes(attribute.name)) {
					value = value.split(/\s+/).filter(Boolean).map(mapId).join(" ");
				}
				if (attribute.name === "class") {
					value = value
						.split(/\s+/)
						.filter(Boolean)
						.sort((a, b) => a.localeCompare(b))
						.join(" ");
				}
				if (attribute.name === "style") {
					value = value
						.split(";")
						.map((declaration) =>
							declaration
								.trim()
								.replace(/\s*:\s*/, ":")
								// computed percentages and lengths, written unrounded by one side
								.replace(/\d+\.\d{3,}/g, (number) => Number(number).toFixed(2))
								// a zero duration the CSSOM drops but a server-written attribute keeps
								.replace(/^(transition:.*?) 0m?s\b/, "$1")
								// the CSSOM writes a hex color as rgb()
								.replace(
									/#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})\b/gi,
									(_, r, g, b) =>
										`rgb(${[r, g, b].map((hex) => Number.parseInt(hex, 16)).join(", ")})`,
								),
						)
						.filter(Boolean)
						.sort((a, b) => a.localeCompare(b))
						.join(";");
				}
				value = value
					// object URLs are per document
					.replace(/^blob:\S+$/, "blob:")
					.replace(/\?t=\d+/g, "")
					.replace(
						/-[A-Za-z0-9_-]{8}\.(js|css|woff2|png|svg|avif|webp)/g,
						".$1",
					);
				return `${attribute.name}="${value}"`;
			})
			.sort((a, b) => a.localeCompare(b));

		const tag = element.tagName.toLowerCase();
		lines.push(
			`${indent}<${tag}${attributes.length ? ` ${attributes.join(" ")}` : ""}>`,
		);
		for (const child of element.childNodes) visit(child, depth + 1);
	};
	visit(root, 0);

	return lines.join("\n");
}

function diffFiles(a: string, b: string) {
	try {
		execFileSync("diff", [a, b], { encoding: "utf8" });
		return "";
	} catch (error) {
		return (error as { stdout?: string }).stdout ?? String(error);
	}
}

async function diffImages(a: Buffer, b: Buffer, outFile: string) {
	const imageA = await rawImage(a);
	const imageB = await rawImage(b);
	const width = Math.max(imageA.width, imageB.width);
	const height = Math.max(imageA.height, imageB.height);
	const diff = Buffer.alloc(width * height * 4);

	let differing = 0;
	for (let y = 0; y < height; y++) {
		for (let x = 0; x < width; x++) {
			const index = (y * width + x) * 4;
			const pixelA = pixelAt(imageA, x, y);
			const pixelB = pixelAt(imageB, x, y);
			const same =
				pixelA !== null &&
				pixelB !== null &&
				Math.abs(pixelA[0] - pixelB[0]) <= 8 &&
				Math.abs(pixelA[1] - pixelB[1]) <= 8 &&
				Math.abs(pixelA[2] - pixelB[2]) <= 8;
			if (!same) differing++;
			const gray = pixelA ? (pixelA[0] + pixelA[1] + pixelA[2]) / 3 / 4 : 0;
			diff[index] = same ? gray : 255;
			diff[index + 1] = same ? gray : 0;
			diff[index + 2] = same ? gray : 0;
			diff[index + 3] = 255;
		}
	}
	await sharp(diff, { raw: { width, height, channels: 4 } })
		.png()
		.toFile(outFile);

	return differing / (width * height);
}

async function rawImage(png: Buffer) {
	const { data, info } = await sharp(png)
		.ensureAlpha()
		.raw()
		.toBuffer({ resolveWithObject: true });
	return { data, width: info.width, height: info.height };
}

function pixelAt(
	image: { data: Buffer; width: number; height: number },
	x: number,
	y: number,
) {
	if (x >= image.width || y >= image.height) return null;
	const index = (y * image.width + x) * 4;
	return [image.data[index], image.data[index + 1], image.data[index + 2]];
}

function parseArgs(argv: string[]) {
	const options: Record<string, string> = {};
	const urls: string[] = [];
	for (const arg of argv) {
		const match = arg.match(/^--([^=]+)=(.*)$/);
		if (match) options[match[1]] = match[2];
		else urls.push(arg);
	}

	return {
		react: options.react ?? "http://localhost:5198",
		solid: options.solid ?? "http://localhost:5199",
		out: options.out,
		concurrency: Number(options.concurrency ?? 1),
		cases: sweepCases({
			urlsFile: options.urls,
			urls: urls.length > 0 || options.urls ? urls : ["/builds"],
			viewers: (options.viewers ?? "anon").split(","),
			viewports: (options.viewports ?? "desktop").split(",") as Viewport[],
			only: options.only,
		}),
	};
}
