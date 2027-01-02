import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, test } from "vitest";

/** One file per snippet, a script that stops noticing its mistake fails here. */
const SNIPPETS = {
	"check-global-classes.ts": {
		extension: "tsx",
		flagged: [
			`<div class="stakc" />;`,
			`<div class={["stack", { gone: isOpen() }]} />;`,
			`<div class={clsx("stack", { gone: isOpen })} />;`,
			`<Tabs listClassName={isOpen() ? "gone" : "stack"} />;`,
		],
		allowed: [
			`<div class="stack md:stack" />;`,
			`<div class={[styles.gone, "stack"]} />;`,
			`<div class={kind() === "gone" ? "stack" : undefined} />;`,
		],
	},
	"check-css-rules.ts": {
		extension: "module.css",
		flagged: [
			".a { position-try-fallbacks: flip-block; }",
			".a { -webkit-line-break: anywhere; }",
			".a { content-visibility: auto; }",
			".a { bottom: var(--layout-nav-height); }",
			".a { position: sticky; top: 55px; }",
			".a { position: sticky; top: var(--layout-nav-height); }",
			".a { &:hover { color: var(--color-success); } }",
		],
		allowed: [
			".a { -webkit-line-clamp: 2; }",
			".a { content-visibility: auto; min-block-size: 2rem; }",
			".a { bottom: var(--mobile-nav-height); }",
			".a { position: sticky; top: var(--layout-sticky-top); }",
			".a { position: absolute; top: 55px; }",
			".a { color: var(--color-fg-success); }",
		],
	},
	"check-falsy-zero-ids.ts": {
		extension: "tsx",
		flagged: [
			weaponCode("if (weaponId) use(weaponId);"),
			weaponCode("if (!row?.weaponId) use(null);"),
			weaponCode("use(row?.weaponId ? 1 : 2);"),
			weaponCode("use(row?.weaponId || null);"),
			weaponCode("use(isOpen && Boolean(weaponId));"),
			weaponCode("if (!selectedId()) use(null);"),
			weaponCode("use(props.selectedId() ? 1 : 2);"),
			weaponCode("use(<Show when={weaponId} />);"),
			weaponCode("use(<Show when={isOpen && selectedId()} />);"),
		],
		allowed: [
			weaponCode("use(weaponId ?? null);"),
			weaponCode(`if (typeof weaponId === "number") use(1);`),
			weaponCode("if (row && isOpen && flag) use(1);"),
			weaponCode("if (isShown() && use(1)) use(2);"),
			weaponCode(`use(<Show when={typeof selectedId() === "number"} />);`),
		],
	},
	"check-temporal-comparisons.ts": {
		extension: "tsx",
		flagged: [
			temporalCode("use(start < end);"),
			temporalCode("use(row.at >= start);"),
			temporalCode("use(start === end);"),
			temporalCode("use(row.endedAt !== start);"),
			temporalCode("use(day === row.day());"),
			temporalCode("instants.sort();"),
			temporalCode("use(instants.includes(start));"),
			temporalCode("R.sortBy(rows, (r) => r.at);"),
			temporalCode(`R.sortBy(rows, [(r) => r.endedAt, "desc"]);`),
			temporalCode("R.unique(instants);"),
			temporalCode("R.uniqueBy(rows, (r) => r.at);"),
			temporalCode("use(new Set(instants));"),
			temporalCode("use(new Map<Temporal.PlainDate, string>());"),
			temporalCode("use(new Map(rows.map((r) => [r.at, r])));"),
			temporalCode("use(Map.groupBy(rows, (r) => r.at));"),
			temporalCode(
				"use(<For each={rows} keyed={(r: (typeof rows)[0]) => r.at} />);",
			),
			temporalCode("use(<For each={[start]} />);"),
			temporalCode("use(<Show when={row.endedAt} keyed />);"),
			temporalCode(`use(typeof row.endedAt === "number");`),
			temporalCode("use(row.endedAt instanceof Date);"),
		],
		allowed: [
			temporalCode("use(Temporal.Instant.compare(start, end) < 0);"),
			temporalCode("use(start.epochMilliseconds < end.epochMilliseconds);"),
			temporalCode("use(start.equals(end));"),
			temporalCode("use(row.endedAt === null || row.endedAt === undefined);"),
			temporalCode("instants.sort(Temporal.Instant.compare);"),
			temporalCode("R.sortBy(rows, (r) => r.at.epochMilliseconds);"),
			temporalCode("R.sortBy(instants, (at) => at.epochMilliseconds);"),
			temporalCode("R.uniqueBy(instants, (at) => at.epochMilliseconds);"),
			temporalCode("use(new Set(instants.map(String)));"),
			temporalCode("use(new Map([[1, start]]));"),
			temporalCode("use(<For each={[start]} keyed={String} />);"),
			temporalCode("use(<For each={rows} />);"),
			temporalCode("use(<Show when={row.endedAt} />);"),
			temporalCode(`use(typeof legacyTime === "number");`),
			temporalCode("use(legacyTime instanceof Date);"),
			temporalCode(
				"use(<For each={rows} keyed={(r: (typeof rows)[0]) => String(r.at)} />);",
			),
		],
	},
};

const BASE_FILES = {
	"tsconfig.json": `{ "compilerOptions": { "strict": true, "jsx": "preserve", "target": "ESNext" }, "include": ["app"] }`,
	"app/global.css": ".stack { display: flex; } .md\\:stack { display: flex; }",
};

const cases = (kind: "flagged" | "allowed") =>
	Object.entries(SNIPPETS).flatMap(([script, snippets]) =>
		snippets[kind].map((code, i) => ({
			script,
			code,
			statement: code.split("\n").at(-1),
			file: `app/${kind}-${i}.${snippets.extension}`,
		})),
	);

describe("check scripts", () => {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), "check-scripts-"));
	const outputs = new Map<string, string>();

	beforeAll(() => {
		for (const script of Object.keys(SNIPPETS)) {
			const directory = path.join(root, script);
			writeProject(
				directory,
				[...cases("flagged"), ...cases("allowed")].filter(
					(snippet) => snippet.script === script,
				),
			);
			const { status, stderr } = spawnSync(
				process.execPath,
				[path.join(import.meta.dirname, script), directory],
				{ encoding: "utf8" },
			);
			outputs.set(script, `exit code ${status}\n${stderr}`);
		}
	});

	afterAll(() => {
		fs.rmSync(root, { recursive: true });
	});

	test.each(Object.keys(SNIPPETS))(
		"%s fails over the flagged files",
		(script) => {
			expect(outputs.get(script)).toContain("exit code 1");
		},
	);

	test.each(cases("flagged"))(
		"$script flags $statement",
		({ script, file }) => {
			expect(outputs.get(script)).toContain(file);
		},
	);

	test.each(cases("allowed"))(
		"$script allows $statement",
		({ script, file }) => {
			expect(outputs.get(script)).not.toContain(file);
		},
	);
});

function weaponCode(statement: string) {
	return [
		// a module, the files would share their globals otherwise
		"export {};",
		"type WeaponId = 0 | 10 | 20;",
		"declare const weaponId: WeaponId | null;",
		"declare const row: { weaponId: WeaponId } | undefined;",
		"declare const selectedId: () => WeaponId | null;",
		"declare const props: { selectedId: () => WeaponId | null };",
		"declare const isOpen: boolean;",
		"declare const isShown: () => boolean;",
		"declare const flag: 0 | 1;",
		"declare function Show(props: { when: unknown }): null;",
		"declare function use(value: unknown): void;",
		statement,
	].join("\n");
}

function temporalCode(statement: string) {
	return [
		"export {};",
		"type Row = { at: Temporal.Instant; endedAt: Temporal.Instant | null; day: () => Temporal.PlainDate };",
		"declare const start: Temporal.Instant;",
		"declare const end: Temporal.Instant;",
		"declare const day: Temporal.PlainDate;",
		"declare const instants: Temporal.Instant[];",
		"declare const legacyTime: Temporal.Instant | Date | number;",
		"declare const row: Row;",
		"declare const rows: Row[];",
		"type By<T> = (item: T) => unknown;",
		`declare const R: { sortBy<T>(items: T[], ...by: Array<By<T> | [By<T>, "asc" | "desc"]>): T[]; unique<T>(items: T[]): T[]; uniqueBy<T>(items: T[], by: By<T>): T[] };`,
		"declare function use(value: unknown): void;",
		statement,
	].join("\n");
}

function writeProject(
	directory: string,
	snippets: Array<{ file: string; code: string }>,
) {
	fs.mkdirSync(path.join(directory, "app"), { recursive: true });
	for (const [file, content] of [
		...Object.entries(BASE_FILES),
		...snippets.map((snippet) => [snippet.file, snippet.code]),
	]) {
		fs.writeFileSync(path.join(directory, file), `${content}\n`);
	}
	spawnSync("git", ["init", "--quiet"], { cwd: directory });
}
