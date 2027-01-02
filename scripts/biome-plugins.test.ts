/** biome-ignore-all lint/suspicious/noTemplateCurlyInString: snippets of code */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, test } from "vitest";

const PLUGINS_DIR = path.join(import.meta.dirname, "../biome-plugins");
const BIOME = path.join(
	PLUGINS_DIR,
	"../node_modules/@biomejs/biome/bin/biome",
);

/** Older plugins without snippets here, new ones need theirs: a plugin whose pattern stops matching fails silently. */
const PLUGINS_WITHOUT_SNIPPETS = [
	"kysely-enforce-where",
	"no-and-conditional-rendering",
	"no-await-without-trx-in-transaction",
	"no-db-inside-transaction",
	"no-dynamic-sql-raw",
	"no-floating-query-builder",
	"no-kysely-sqlite-helpers",
	"no-promise-all-queries",
	"no-raw-db-writes-in-dev-seed",
	"no-raw-db-writes-in-tests",
	"no-raw-handlers",
	"no-raw-locators-in-specs",
	"no-raw-search-params",
	"no-raw-web-storage",
	"no-relative-links",
	"no-where-eq-null",
];

/** One statement per snippet. The flagged ones have the shape of the bugs the plugin was written for. */
const SNIPPETS: Record<string, { flagged: string[]; allowed: string[] }> = {
	"no-raw-date-formatting": {
		flagged: [
			`date.toLocaleDateString("en-US", { month: "short" });`,
			"vod.viewCount.toLocaleString();",
			"new Intl.DateTimeFormat(i18n.language).format(date);",
		],
		allowed: [
			"<LocaleTime date={article.date} />;",
			"formatter.format(date);",
			"new Intl.NumberFormat(i18n.language).format(count);",
		],
	},
	"no-fetch-without-timeout": {
		flagged: [
			"await fetch(url);",
			`await fetch(url, { method: "POST" });`,
			"await fetch(`${API_URL}/users`, options);",
		],
		allowed: [
			"await fetchWithTimeout(url);",
			"await fetch(url, { signal: AbortSignal.timeout(1000) });",
			"await fetch(url, { method, signal });",
		],
	},
	"no-stringified-errors-in-logs": {
		flagged: [
			"logger.error(`Failed to refresh cache: ${err}`);",
			"logger.warn(`Failed for ${tournament.id}: ${e}`);",
			"logger.error(`Failed: ${error.message}`);",
			"logger.error(`Failed: ${error ?? 'no value'}`);",
		],
		allowed: [
			`logger.error("Failed to refresh cache", err);`,
			"logger.error(`Failed for ${tournament.id}`, error);",
			"logger.info(`Skipped: ${error}`);",
		],
	},
	"no-raw-like": {
		flagged: [
			'query.where("Team.name", "like", `%${name}%`);',
			`eb("Team.name", "not like", pattern);`,
		],
		allowed: [
			`query.where("Trophy.code", "like", XpTrophy.CODE_LIKE_PATTERN);`,
			`query.where("Trophy.code", "like", CODE_LIKE_PATTERN);`,
			`query.where("Team.name", "=", name);`,
		],
	},
	"no-localized-slugs": {
		flagged: [
			"mySlugify(t(`weapons:MAIN_${id}`));",
			`mySlugify(t("weapons:MAIN", { count }));`,
		],
		allowed: [
			"mySlugify(englishWeaponName(weapon));",
			`mySlugify(t("weapons:MAIN", { lng: "en" }));`,
		],
	},
	"no-array-truthiness": {
		flagged: [
			"const a = sources.flatMap((s) => s.placements) ? [idx] : [];",
			"if (teams.filter((team) => team.checkedIn)) run();",
			"const b = !teams.filter((team) => team.checkedIn);",
		],
		allowed: [
			"const a = teams.filter((team) => team.checkedIn).length ? 1 : 2;",
			"if (teams.some((team) => team.checkedIn)) run();",
			"const b = isOpen ? teams.filter((team) => team.checkedIn) : [];",
			"const c = !set.has(teams.map((team) => team.id));",
		],
	},
	"no-remeda-is-deep-equal": {
		flagged: [
			"if (R.isDeepEqual(previous, next)) close();",
			"createMemo(() => props.user, { equals: R.isDeepEqual });",
			`import { isDeepEqual } from "remeda";`,
			`import { isDeepEqual, omit } from "remeda";`,
			`import { isDeepEqual as isSame } from "remeda";`,
		],
		allowed: [
			"if (isDeepEqual(previous, next)) close();",
			`import { isDeepEqual } from "~/utils/deep-equal";`,
			`import { isShallowEqual, omit } from "remeda";`,
		],
	},
	"no-date": {
		flagged: [
			"const now = new Date();",
			"const now = Date.now();",
			"const noon = Date.UTC(2027, 0, 1, 12);",
			"const now = globalThis.Date.now();",
			"const isDate = value instanceof Date;",
			`vi.spyOn(Date, "now");`,
			"const schema = v.object({ at: v.nullable(v.date()) });",
			"const schema = v.instance(Date);",
			"let startsAt: Date | null;",
			"function days(from: Temporal.Instant): Array<Date> {}",
			"type DateConstructor = typeof Date;",
		],
		allowed: [
			"const now = Temporal.Now.instant();",
			`const day = Temporal.PlainDate.from("2027-01-01");`,
			"let day: Temporal.PlainDate;",
			`import { DatePicker } from "./DatePicker";`,
			"<DatePicker date={event.date} />;",
			"const day = row.date();",
			"const schema = v.isoDate();",
			"const labels = { Date: 1, date: 2 };",
			`vi.useFakeTimers({ toFake: ["Date"] });`,
		],
	},
	"no-unasserted-locator-state": {
		flagged: [
			"await page.locators.save.isVisible();",
			"await checkbox.isChecked();",
			"locator.isHidden();",
		],
		allowed: [
			"await expect(locator).toBeVisible();",
			"const isOpen = await panel.isVisible();",
			"if (await panel.isVisible()) close();",
		],
	},
};

const pluginNames = fs
	.readdirSync(PLUGINS_DIR)
	.filter((file) => file.endsWith(".grit"))
	.map((file) => path.basename(file, ".grit"));

describe("biome plugins", () => {
	const directory = fs.mkdtempSync(path.join(os.tmpdir(), "biome-plugins-"));
	let reportedFiles: string[] = [];

	beforeAll(() => {
		reportedFiles = lintSnippets(directory);
	}, 60_000);

	afterAll(() => {
		fs.rmSync(directory, { recursive: true });
	});

	test("every plugin has snippets", () => {
		expect(
			new Set([...Object.keys(SNIPPETS), ...PLUGINS_WITHOUT_SNIPPETS]),
		).toEqual(new Set(pluginNames));
	});

	test.each(snippetFiles("flagged"))("$plugin flags $snippet", ({ file }) => {
		expect(reportedFiles).toContain(file);
	});

	test.each(snippetFiles("allowed"))("$plugin allows $snippet", ({ file }) => {
		expect(reportedFiles).not.toContain(file);
	});
});

function snippetFiles(kind: "flagged" | "allowed") {
	return Object.entries(SNIPPETS).flatMap(([plugin, snippets]) =>
		snippets[kind].map((snippet, i) => ({
			plugin,
			snippet,
			file: `${plugin}/${kind}-${i}.tsx`,
		})),
	);
}

/** Lints all the snippets in one Biome run, each with only its own plugin on. Returns the files with a finding. */
function lintSnippets(directory: string) {
	for (const { file, snippet } of [
		...snippetFiles("flagged"),
		...snippetFiles("allowed"),
	]) {
		fs.mkdirSync(path.join(directory, path.dirname(file)), {
			recursive: true,
		});
		fs.writeFileSync(path.join(directory, file), `${snippet}\n`);
	}
	fs.writeFileSync(
		path.join(directory, "biome.json"),
		JSON.stringify({
			root: true,
			overrides: Object.keys(SNIPPETS).map((plugin) => ({
				includes: [`${plugin}/**`],
				plugins: [path.join(PLUGINS_DIR, `${plugin}.grit`)],
			})),
		}),
	);

	const { stdout, stderr } = spawnSync(
		process.execPath,
		[
			BIOME,
			"lint",
			"--only=plugin",
			"--reporter=json",
			"--max-diagnostics=none",
			".",
		],
		{ cwd: directory, encoding: "utf8" },
	);
	if (!stdout) throw new Error(`Biome failed: ${stderr}`);

	const report = JSON.parse(stdout) as {
		diagnostics: Array<{ location: { path: string } }>;
	};

	return report.diagnostics.map((diagnostic) =>
		diagnostic.location.path.replaceAll("\\", "/").replace(/^\.\//, ""),
	);
}
