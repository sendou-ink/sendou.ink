// twin-of: TabBar.tsx@c3fe86b25ab7
import { createEffect, For, onSettled } from "solid-js";
import { SendouButton } from "~/components/elements/Button";
import { Plus, Trash2 } from "~/components/icons/lucide";
import { useExternalStore } from "~/hooks/useExternalStore";
import { useTranslation } from "~/modules/i18n/useTranslation";
import * as Hotkeys from "../canvas/Hotkeys";
import * as LongPress from "../canvas/LongPress";
import * as PlanChrome from "../core/PlanChrome";
import {
	MAX_TABS,
	type Point,
	TAB_NAME_MAX_LENGTH,
} from "../core/PlanDocument";
import type { PlanEditor } from "../core/PlanEditor";
import * as PlanHotkeys from "../core/PlanHotkeys";
import * as PlanTabs from "../core/PlanTabs";
import { useDerived } from "../hooks/useDerived";
import { isComposing } from "../plans-utils";
import styles from "./TabBar.module.css";

/**
 * The plan's tabs under the map: click one to show it, double click to rename it, right click
 * or long press for its menu, and buttons adding a copy of the tab shown and deleting it.
 */
export function TabBar(props: {
	editor: PlanEditor;
	/** `false` while no map has been picked yet, when there is nothing to copy into a new tab. */
	isMapShown: boolean;
	/** The tab whose name is being typed. */
	renamingTabId: string | null;
	onRenamingTabIdChange: (id: string | null) => void;
	/** A tab was right clicked or long pressed at a point of the page. */
	onTabContextMenu: (id: string, clientPoint: Point) => void;
	class?: string;
}) {
	const { t } = useTranslation(["plans", "common"]);
	const editor = props.editor;
	const isMac = Hotkeys.isMac();
	const tabs = useDerived(() => PlanChrome.tabs(editor));
	const activeTabId = useExternalStore(
		editor.subscribe,
		editor.getActiveTabId,
		editor.getActiveTabId,
	);
	const isFull = () => tabs().length >= MAX_TABS;
	const addLabel = () =>
		isFull()
			? t("plans:tabs.full", { max: MAX_TABS })
			: `${t("plans:tabs.add")} (${PlanHotkeys.hint({ type: "addTab" }, { isMac })})`;
	const deleteLabel = () =>
		`${t("plans:tabs.delete")} (${PlanHotkeys.hint({ type: "removeTab" }, { isMac })})`;

	return (
		<div class={[styles.tabBar, props.class]} role="toolbar" aria-label="Tabs">
			<div class={styles.tabs}>
				<For each={tabs()} keyed={(tab) => tab.id}>
					{(tab, index) => (
						<Tab
							tab={tab()}
							number={index() + 1}
							isActive={tab().id === activeTabId()}
							isRenaming={tab().id === props.renamingTabId}
							onSelect={() => editor.setActiveTab(tab().id)}
							onRename={() => props.onRenamingTabIdChange(tab().id)}
							onRenamed={(name) => {
								props.onRenamingTabIdChange(null);
								if (name === null) return;
								editor.applyToPlan(
									PlanTabs.renameTab(editor.getPlan(), tab().id, name),
								);
							}}
							onContextMenu={(clientPoint) =>
								props.onTabContextMenu(tab().id, clientPoint)
							}
						/>
					)}
				</For>
			</div>
			<div class={styles.actions}>
				<SendouButton
					variant="minimal"
					shape="square"
					size="small"
					icon={<Plus />}
					aria-label={addLabel()}
					title={addLabel()}
					isDisabled={isFull() || !props.isMapShown}
					onClick={() =>
						editor.applyToPlan(
							PlanTabs.addTab(editor.getPlan(), editor.getActiveTabId()),
						)
					}
					testId="plan-add-tab-button"
				/>
				<SendouButton
					variant="minimal-destructive"
					shape="square"
					size="small"
					icon={<Trash2 />}
					aria-label={deleteLabel()}
					title={deleteLabel()}
					isDisabled={tabs().length <= 1}
					onClick={() =>
						editor.applyToPlan(
							PlanTabs.removeTab(editor.getPlan(), editor.getActiveTabId()),
						)
					}
					testId="plan-remove-tab-button"
				/>
			</div>
		</div>
	);
}

function Tab(props: {
	tab: PlanChrome.TabShown;
	/** Its place in the tab bar from 1, what an unnamed tab is known by. */
	number: number;
	isActive: boolean;
	isRenaming: boolean;
	onSelect: () => void;
	onRename: () => void;
	/** The name typed, `null` when the typing was cancelled. */
	onRenamed: (name: string | null) => void;
	onContextMenu: (clientPoint: Point) => void;
}) {
	const { t } = useTranslation(["plans", "common"]);
	const longPress = LongPress.create((clientPoint) =>
		props.onContextMenu(clientPoint),
	);
	let element!: HTMLDivElement;
	const label = () =>
		props.tab.name
			? t("common:tabNamed", { number: props.number, name: props.tab.name })
			: t("common:tabNumbered", { number: props.number });

	// brings the tab shown into view when the tabs don't all fit, e.g. one shown by a hotkey
	createEffect(
		() => props.isActive,
		(isActive) => {
			if (isActive) {
				element.scrollIntoView({ block: "nearest", inline: "nearest" });
			}
		},
	);

	return (
		<div ref={element} class={styles.tab} data-active={String(props.isActive)}>
			{props.isRenaming ? (
				<>
					<span class={styles.number}>{props.number}</span>
					<TabNameInput name={props.tab.name} onRenamed={props.onRenamed} />
				</>
			) : (
				<button
					type="button"
					class={styles.tabButton}
					aria-pressed={props.isActive ? "true" : "false"}
					aria-label={label()}
					title={label()}
					onClick={() => {
						if (!longPress.didFire()) props.onSelect();
					}}
					onDblClick={() => props.onRename()}
					onContextMenu={(event) => {
						event.preventDefault();
						props.onContextMenu([event.clientX, event.clientY]);
					}}
					onPointerDown={(event) => longPress.pointerDown(event)}
					onPointerMove={(event) => longPress.pointerMove(event)}
					onPointerUp={() => longPress.cancel()}
					onPointerCancel={() => longPress.cancel()}
					data-testid={`plan-tab-${props.number}`}
				>
					<span class={styles.number}>{props.number}</span>
					{props.tab.name ? (
						<span class={styles.name}>{props.tab.name}</span>
					) : null}
				</button>
			)}
		</div>
	);
}

/** The field the tab's name is typed in, focused as it opens. */
function TabNameInput(props: {
	name: string | undefined;
	onRenamed: (name: string | null) => void;
}) {
	const { t } = useTranslation(["plans", "common"]);
	let input!: HTMLInputElement;
	let isCancelled = false;

	onSettled(() => {
		input.focus();
	});

	return (
		<input
			ref={input}
			class={styles.nameInput}
			defaultValue={props.name}
			maxlength={TAB_NAME_MAX_LENGTH}
			placeholder={t("plans:tabs.name")}
			aria-label={t("plans:tabs.name")}
			onFocus={(event) => {
				isCancelled = false;
				event.currentTarget.select();
			}}
			onBlur={(event) =>
				props.onRenamed(isCancelled ? null : event.currentTarget.value)
			}
			onKeyDown={(event) => {
				if (isComposing(event)) return;
				if (event.key !== "Enter" && event.key !== "Escape") return;

				isCancelled = event.key === "Escape";
				event.currentTarget.blur();
			}}
			data-testid="plan-tab-name-input"
		/>
	);
}
