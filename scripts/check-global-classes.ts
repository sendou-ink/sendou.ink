/** biome-ignore-all lint/suspicious/noConsole: CLI script output */

// checks that every plain class name in a `className` ("stack md") is in one of the global stylesheets,
// run by `pnpm run checks`. A class whose styles were removed or moved to a CSS module, or a utility
// class that never existed, otherwise only shows as missing styles. Classes of CSS modules (`styles.x`)
// are not looked at

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import postcss from "postcss";
import { parseSync } from "vite";

/** Another directory is only given by the test of this script. */
const ROOT_DIR = path.resolve(
	process.argv[2] ?? path.join(import.meta.dirname, ".."),
);
const require = createRequire(import.meta.url);
/** On an element for something else than our CSS to find it. */
const CLASSES_WITHOUT_STYLES = new Set<string>([]);

const CLASS_IN_SELECTOR_REGEX = /\.(-?[_a-zA-Z](?:[\w-]|\\.)*)/g;
const GLOBAL_SELECTOR_REGEX = /:global\(([^)]*)\)/g;

type AstNode = { type: string; start: number; [key: string]: unknown };

const files = trackedFiles();
const codeFiles = files
	.filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file))
	.map((file) => ({ file, ...parseCode(file) }));

const globalClasses = new Set(CLASSES_WITHOUT_STYLES);
for (const file of files.filter((candidate) => candidate.endsWith(".css"))) {
	const { local, global } = classesOf(path.join(ROOT_DIR, file));
	if (!file.endsWith(".module.css")) addAll(globalClasses, local);
	addAll(globalClasses, global);
}
for (const stylesheet of packageStylesheets()) {
	addAll(globalClasses, classesOf(stylesheet).local);
}

const problems: string[] = [];
let checkedCount = 0;

for (const { file, source, program } of codeFiles) {
	walk(program, (node) => {
		if (
			node.type === "JSXAttribute" &&
			/^(className|\w+ClassName)$/.test(String((node.name as AstNode).name))
		) {
			for (const literal of classLiterals(node.value as AstNode | null)) {
				for (const name of literal.text.split(/\s+/).filter(Boolean)) {
					checkedCount++;
					if (globalClasses.has(name)) continue;

					problems.push(
						`${file}:${lineOf(source, literal.node.start)} "${name}"`,
					);
				}
			}
		}
	});
}

if (problems.length > 0) {
	console.error(
		`${problems.length} classes that are in no global stylesheet (app/styles):\n${problems.join("\n")}`,
	);
	process.exit(1);
}
console.log(`global classes ok (${checkedCount} uses)`);

/** The string literals of a `className` value that end up in it, not those only compared against. */
function classLiterals(
	node: AstNode | null,
): Array<{ node: AstNode; text: string }> {
	if (!node) return [];

	switch (node.type) {
		case "Literal":
			return typeof node.value === "string" ? [{ node, text: node.value }] : [];
		case "JSXExpressionContainer":
			return classLiterals(node.expression as AstNode);
		case "ConditionalExpression":
			return [
				...classLiterals(node.consequent as AstNode),
				...classLiterals(node.alternate as AstNode),
			];
		case "LogicalExpression":
			return classLiterals(node.right as AstNode);
		case "ArrayExpression":
			return (node.elements as Array<AstNode | null>).flatMap(classLiterals);
		case "CallExpression":
			return (node.callee as AstNode).name === "clsx"
				? (node.arguments as AstNode[]).flatMap(classLiterals)
				: [];
		case "ObjectExpression":
			return (node.properties as AstNode[]).flatMap((property) => {
				if (property.type !== "Property" || property.computed) return [];
				const key = property.key as AstNode;

				return [{ node: key, text: String(key.name ?? key.value) }];
			});
		default:
			return [];
	}
}

/** Stylesheets of npm packages the app imports, they style by global class names. */
function packageStylesheets() {
	const stylesheets = new Set<string>();
	for (const { program } of codeFiles) {
		walk(program, (node) => {
			if (
				node.type !== "ImportDeclaration" &&
				node.type !== "ImportExpression"
			) {
				return;
			}
			const specifier = String((node.source as AstNode).value).split("?")[0];
			if (!specifier.endsWith(".css") || /^[.~]/.test(specifier)) return;

			stylesheets.add(require.resolve(specifier));
		});
	}

	return stylesheets;
}

function classesOf(cssFile: string) {
	const local = new Set<string>();
	const global = new Set<string>();
	postcss.parse(fs.readFileSync(cssFile, "utf8")).walkRules((rule) => {
		for (const [, selector] of rule.selector.matchAll(GLOBAL_SELECTOR_REGEX)) {
			addAll(global, classNames(selector));
		}
		addAll(local, classNames(rule.selector.replace(GLOBAL_SELECTOR_REGEX, "")));
	});

	return { local, global };
}

function classNames(selector: string) {
	return [...selector.matchAll(CLASS_IN_SELECTOR_REGEX)].map((match) =>
		match[1].replace(/\\(.)/g, "$1"),
	);
}

function walk(value: unknown, visit: (node: AstNode) => void) {
	if (Array.isArray(value)) {
		for (const item of value) walk(item, visit);
		return;
	}
	if (typeof value !== "object" || value === null) return;

	if ("type" in value) visit(value as AstNode);
	for (const child of Object.values(value)) {
		if (typeof child === "object") walk(child, visit);
	}
}

function parseCode(file: string) {
	const source = fs.readFileSync(path.join(ROOT_DIR, file), "utf8");

	return {
		source,
		program: parseSync(file, source).program as unknown as AstNode,
	};
}

function trackedFiles() {
	return execFileSync(
		"git",
		[
			"ls-files",
			"--cached",
			"--others",
			"--exclude-standard",
			"app/*.css",
			"app/*.ts",
			"app/*.tsx",
		],
		{ cwd: ROOT_DIR, encoding: "utf8" },
	)
		.split("\n")
		.filter((file) => file && fs.existsSync(path.join(ROOT_DIR, file)));
}

function addAll(target: Set<string>, names: Iterable<string>) {
	for (const name of names) target.add(name);
}

function lineOf(source: string, index: number) {
	return source.slice(0, index).split("\n").length;
}
