/**
 * The values of a form: a plain immutable object replaced on every write, read by path. Each path read has
 * a signal of its own, and a write notifies only those whose value it changed. It is not a store since fields
 * and pages compare, clone and submit the values as the plain objects they are.
 */

import { type Accessor, createSignal } from "solid-js";
import { childValue, parsePath } from "./utils";

type Values = Record<string, unknown>;

export interface FormValues {
	/** All values, tracking every change. */
	all: () => Values;
	/** The value at a path (e.g. `"matches[2].mode"`), tracking only it. */
	at: (path: string) => unknown;
	/** All values without tracking, for event handlers and effects. */
	latest: () => Values;
	set: (values: Values) => void;
}

interface PathNode {
	/** The value as last written, which the signal lags until the next flush. */
	latest: unknown;
	track: Accessor<unknown>;
	notify: (value: unknown) => void;
	children: Map<string | number, PathNode>;
}

/** Reads return the latest value, also right after a write in the same event handler. */
export function create(initialValues: Values): FormValues {
	const root = createPathNode(initialValues);
	const nodes = new Map<string, PathNode>();

	const nodeAt = (path: string) => {
		const known = nodes.get(path);
		if (known) return known;

		let node = root;
		for (const key of parsePath(path)) {
			node = childNode(node, key);
		}
		nodes.set(path, node);

		return node;
	};

	return {
		all: () => read(root) as Values,
		at: (path) => read(nodeAt(path)),
		latest: () => root.latest as Values,
		set: (values) => write(root, values),
	};
}

function read(node: PathNode) {
	node.track();

	return node.latest;
}

function write(node: PathNode, value: unknown) {
	if (node.latest === value) return;

	node.latest = value;
	node.notify(value);
	for (const [key, child] of node.children) {
		write(child, childValue(value, key));
	}
}

function childNode(parent: PathNode, key: string | number) {
	let child = parent.children.get(key);
	if (!child) {
		child = createPathNode(childValue(parent.latest, key));
		parent.children.set(key, child);
	}

	return child;
}

function createPathNode(value: unknown): PathNode {
	const [track, setValue] = createSignal(value);

	return {
		latest: value,
		track,
		notify: (newValue) => setValue(() => newValue),
		children: new Map(),
	};
}
