import clsx from "clsx";
import { Plus, Trash2 } from "lucide-react";
import * as React from "react";
import { useTranslation } from "react-i18next";
import { SendouButton } from "~/components/elements/Button";
import { useLatestRef } from "~/hooks/useLatestRef";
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
export function TabBar({
	editor,
	isMapShown,
	renamingTabId,
	onRenamingTabIdChange,
	onTabContextMenu,
	className,
}: {
	editor: PlanEditor;
	/** `false` while no map has been picked yet, when there is nothing to copy into a new tab. */
	isMapShown: boolean;
	/** The tab whose name is being typed. */
	renamingTabId: string | null;
	onRenamingTabIdChange: (id: string | null) => void;
	/** A tab was right clicked or long pressed at a point of the page. */
	onTabContextMenu: (id: string, clientPoint: Point) => void;
	className?: string;
}) {
	const { t } = useTranslation(["common"]);
	const [isMac] = React.useState(Hotkeys.isMac);
	const tabs = useDerived(() => PlanChrome.tabs(editor));
	const activeTabId = React.useSyncExternalStore(
		editor.subscribe,
		editor.getActiveTabId,
	);
	const isFull = tabs.length >= MAX_TABS;
	const addLabel = isFull
		? t("common:plans.tabs.full", { max: MAX_TABS })
		: `${t("common:plans.tabs.add")} (${PlanHotkeys.hint({ type: "addTab" }, { isMac })})`;
	const deleteLabel = `${t("common:plans.tabs.delete")} (${PlanHotkeys.hint({ type: "removeTab" }, { isMac })})`;

	return (
		<div
			className={clsx(styles.tabBar, className)}
			role="toolbar"
			aria-label="Tabs"
		>
			<div className={styles.tabs}>
				{tabs.map((tab, index) => (
					<Tab
						key={tab.id}
						tab={tab}
						number={index + 1}
						isActive={tab.id === activeTabId}
						isRenaming={tab.id === renamingTabId}
						onSelect={() => editor.setActiveTab(tab.id)}
						onRename={() => onRenamingTabIdChange(tab.id)}
						onRenamed={(name) => {
							onRenamingTabIdChange(null);
							if (name === null) return;
							editor.applyToPlan(
								PlanTabs.renameTab(editor.getPlan(), tab.id, name),
							);
						}}
						onContextMenu={(clientPoint) =>
							onTabContextMenu(tab.id, clientPoint)
						}
					/>
				))}
			</div>
			<div className={styles.actions}>
				<SendouButton
					variant="minimal"
					shape="square"
					size="small"
					icon={<Plus />}
					aria-label={addLabel}
					title={addLabel}
					isDisabled={isFull || !isMapShown}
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
					aria-label={deleteLabel}
					title={deleteLabel}
					isDisabled={tabs.length <= 1}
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

function Tab({
	tab,
	number,
	isActive,
	isRenaming,
	onSelect,
	onRename,
	onRenamed,
	onContextMenu,
}: {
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
	const { t } = useTranslation(["common"]);
	const onContextMenuRef = useLatestRef(onContextMenu);
	const [longPress] = React.useState(() =>
		LongPress.create((clientPoint) => onContextMenuRef.current(clientPoint)),
	);
	const isCancelledRef = React.useRef(false);
	const label = tab.name
		? t("common:plans.tabs.named", { number, name: tab.name })
		: t("common:plans.tabs.numbered", { number });

	return (
		<div
			className={styles.tab}
			data-active={isActive}
			ref={isActive ? scrollIntoView : undefined}
		>
			{isRenaming ? (
				<>
					<span className={styles.number}>{number}</span>
					<input
						className={styles.nameInput}
						defaultValue={tab.name}
						maxLength={TAB_NAME_MAX_LENGTH}
						placeholder={t("common:plans.tabs.name")}
						aria-label={t("common:plans.tabs.name")}
						// biome-ignore lint/a11y/noAutofocus: opened by the user to type the name
						autoFocus
						onFocus={(event) => {
							isCancelledRef.current = false;
							event.currentTarget.select();
						}}
						onBlur={(event) =>
							onRenamed(
								isCancelledRef.current ? null : event.currentTarget.value,
							)
						}
						onKeyDown={(event) => {
							if (isComposing(event.nativeEvent)) return;
							if (event.key !== "Enter" && event.key !== "Escape") return;

							isCancelledRef.current = event.key === "Escape";
							event.currentTarget.blur();
						}}
						data-testid="plan-tab-name-input"
					/>
				</>
			) : (
				<button
					type="button"
					className={styles.tabButton}
					aria-pressed={isActive}
					aria-label={label}
					title={label}
					onClick={() => {
						if (!longPress.didFire()) onSelect();
					}}
					onDoubleClick={onRename}
					onContextMenu={(event) => {
						event.preventDefault();
						onContextMenu([event.clientX, event.clientY]);
					}}
					onPointerDown={(event) => longPress.pointerDown(event.nativeEvent)}
					onPointerMove={(event) => longPress.pointerMove(event.nativeEvent)}
					onPointerUp={longPress.cancel}
					onPointerCancel={longPress.cancel}
					data-testid={`plan-tab-${number}`}
				>
					<span className={styles.number}>{number}</span>
					{tab.name ? <span className={styles.name}>{tab.name}</span> : null}
				</button>
			)}
		</div>
	);
}

/** Brings the tab shown into view when the tabs don't all fit, e.g. one shown by a hotkey. */
function scrollIntoView(tab: HTMLElement | null) {
	tab?.scrollIntoView({ block: "nearest", inline: "nearest" });
}
