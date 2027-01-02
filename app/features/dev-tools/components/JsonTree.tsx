import { createMemo, For, Match, Show, Switch } from "solid-js";
import { createSeededSignal } from "~/hooks/seeded-signal";
import { isTemporal } from "~/utils/deep-equal";
import styles from "./JsonTree.module.css";

const MAX_CHILDREN = 100;

/** Collapsible view of JSON-like data. Levels above `openDepth` start expanded. */
export function JsonTree(props: { value: unknown; openDepth?: number }) {
	return (
		<div class={styles.tree}>
			<JsonNode
				name={null}
				value={props.value}
				depth={0}
				openDepth={props.openDepth ?? 1}
			/>
		</div>
	);
}

function JsonNode(props: {
	name: string | null;
	value: unknown;
	depth: number;
	openDepth: number;
}) {
	const [isOpen, setIsOpen] = createSeededSignal(
		() => props.depth < props.openDepth,
	);
	const label = () =>
		props.name === null ? null : <span class={styles.key}>{props.name}:</span>;

	const entries = createMemo((): Array<[string, unknown]> => {
		const value = props.value;
		if (!isExpandable(value)) return [];

		return Array.isArray(value)
			? value.map((item, index) => [String(index), item])
			: Object.entries(value);
	});
	const shown = () => entries().slice(0, MAX_CHILDREN);

	return (
		<Show
			when={isExpandable(props.value)}
			fallback={
				<div class={styles.leaf}>
					{label()} <Primitive value={props.value} />
				</div>
			}
		>
			<details
				open={isOpen()}
				onToggle={(event) => setIsOpen(event.currentTarget.open)}
			>
				<summary class={styles.summary}>
					{label()}{" "}
					<span class={styles.preview}>
						{Array.isArray(props.value)
							? `Array(${entries().length})`
							: `{${entries().length === 0 ? "" : " … "}}`}
					</span>
					{!Array.isArray(props.value) && entries().length > 0 ? (
						<span class={styles.count}>{entries().length} keys</span>
					) : null}
				</summary>
				<Show when={isOpen()}>
					<div class={styles.children}>
						<For each={shown()} keyed={([key]) => key}>
							{(entry) => (
								<JsonNode
									name={entry()[0]}
									value={entry()[1]}
									depth={props.depth + 1}
									openDepth={props.openDepth}
								/>
							)}
						</For>
						{entries().length > shown().length ? (
							<div class={styles.more}>
								…{entries().length - shown().length} more
							</div>
						) : null}
					</div>
				</Show>
			</details>
		</Show>
	);
}

function Primitive(props: { value: unknown }) {
	return (
		<Switch fallback={<span class={styles.null}>{String(props.value)}</span>}>
			<Match when={props.value === null || props.value === undefined}>
				<span class={styles.null}>{String(props.value)}</span>
			</Match>
			<Match when={typeof props.value === "string"}>
				<span class={styles.string}>"{props.value as string}"</span>
			</Match>
			<Match
				when={
					typeof props.value === "number" || typeof props.value === "bigint"
				}
			>
				<span class={styles.number}>{String(props.value)}</span>
			</Match>
			<Match when={typeof props.value === "boolean"}>
				<span class={styles.boolean}>{String(props.value)}</span>
			</Match>
			<Match when={isTemporalValue(props.value)}>
				<span class={styles.string}>{String(props.value)}</span>
			</Match>
			<Match
				when={
					props.value instanceof Map || props.value instanceof Set
						? props.value
						: null
				}
			>
				{(collection) => (
					<span class={styles.null}>
						{collection() instanceof Map ? "Map" : "Set"}({collection().size})
					</span>
				)}
			</Match>
			<Match when={props.value instanceof Promise}>
				<span class={styles.null}>Promise (deferred)</span>
			</Match>
		</Switch>
	);
}

function isTemporalValue(value: unknown) {
	return typeof value === "object" && value !== null && isTemporal(value);
}

function isExpandable(value: unknown): value is object {
	if (typeof value !== "object" || value === null) return false;
	if (isTemporalValue(value) || value instanceof Promise) return false;
	if (value instanceof Map || value instanceof Set) return false;

	return true;
}
