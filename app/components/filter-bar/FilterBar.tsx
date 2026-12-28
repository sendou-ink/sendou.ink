import type { JSX } from "@solidjs/web";
import clsx from "clsx";
import {
	children,
	createMemo,
	createSignal,
	For,
	onFlush,
	Show,
} from "solid-js";
import { ChevronDown, Plus, RotateCcw, X } from "~/components/icons/lucide";
import { useUser } from "~/features/auth/core/user";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { SendouButton } from "../elements/Button";
import { SendouMenu, SendouMenuItem } from "../elements/Menu";
import { SendouPopover } from "../elements/Popover";
import { WithTriggerProps } from "../elements/Trigger";
import { LogInPopover } from "../LogInPopover";
import styles from "./FilterBar.module.css";

/**
 * A pill of the filter bar. Keep the pill objects stable, reading changing values through getters
 * (an element-valued getter creates its element where the bar renders it, `popover` only while open).
 */
export interface FilterBarPill {
	key: string;
	/** Translated filter name shown on the pill and in the add filter menu. */
	name: string;
	/** Translated current value shown on the pill. Null when the filter is at its default. */
	formattedValue: JSX.Element | null;
	/** Popover content. Inputs inside write search params directly (instant apply). */
	popover: JSX.Element;
	/** Resets the pill's param(s) to defaults. Renders the remove button. */
	onRemove?: () => void;
	/** Writes a starting value when the pill is added from the menu. */
	onAdd?: () => void;
	/** Usable logged out, where every other pill prompts to log in instead. */
	usableLoggedOut?: boolean;
	icon?: JSX.Element;
	popoverClassName?: string;
	testId?: string;
}

export function FilterBar(props: {
	pills: FilterBarPill[];
	/** Resets every pill's param(s) to defaults. Renders the reset button. */
	onReset?: () => void;
	actions?: JSX.Element;
}) {
	const user = useUser();
	const isLoggedIn = () => Boolean(user());
	const { t } = useTranslation();
	const [justAddedKeys, setJustAddedKeys] = createSignal<ReadonlySet<string>>(
		new Set(),
	);
	const [openPillKey, setOpenPillKey] = createSignal<string | null>(null);
	const pills = createMemo(() => props.pills);
	const actions = children(() => props.actions);

	/** A logged out visitor has no add filter menu to bring a pill back with. */
	const isPinned = (pill: FilterBarPill) =>
		!isLoggedIn() && Boolean(pill.usableLoggedOut);

	const isVisible = (pill: FilterBarPill) =>
		pill.formattedValue !== null ||
		justAddedKeys().has(pill.key) ||
		isPinned(pill);

	const isRemovable = (pill: FilterBarPill) =>
		Boolean(pill.onRemove) && (pill.formattedValue !== null || !isPinned(pill));

	const visiblePills = () => pills().filter(isVisible);
	const hiddenPills = () => pills().filter((pill) => !isVisible(pill));

	const addPill = (pill: FilterBarPill) => {
		setJustAddedKeys((prev) => new Set(prev).add(pill.key));
		setOpenPillKey(pill.key);
		onFlush(() => pill.onAdd?.());
	};

	const removePill = (pill: FilterBarPill) => {
		setJustAddedKeys((prev) => {
			const next = new Set(prev);
			next.delete(pill.key);
			return next;
		});
		if (openPillKey() === pill.key) {
			setOpenPillKey(null);
		}
		onFlush(() => pill.onRemove?.());
	};

	const resetPills = () => {
		setJustAddedKeys(new Set<string>());
		setOpenPillKey(null);
		onFlush(() => props.onReset?.());
	};

	return (
		<div class={styles.bar}>
			<For each={visiblePills()} keyed={(pill) => pill.key}>
				{(pill) => (
					<FilterPill
						pill={pill()}
						showLogInPrompt={!isLoggedIn() && !pill().usableLoggedOut}
						isOpen={openPillKey() === pill().key}
						onOpenChange={(isOpen) =>
							setOpenPillKey(isOpen ? pill().key : null)
						}
						onRemove={
							isRemovable(pill()) ? () => removePill(pill()) : undefined
						}
					/>
				)}
			</For>
			{hiddenPills().length > 0 ? (
				<AddFilterMenu
					pills={hiddenPills()}
					isLoggedIn={isLoggedIn()}
					onAdd={addPill}
				/>
			) : null}
			{props.onReset || actions() ? (
				<div class={styles.actions}>
					{props.onReset ? (
						<SendouButton icon={<RotateCcw />} onClick={resetPills}>
							{t("actions.reset")}
						</SendouButton>
					) : null}
					{actions()}
				</div>
			) : null}
		</div>
	);
}

function FilterPill(props: {
	pill: FilterBarPill;
	showLogInPrompt: boolean;
	isOpen: boolean;
	onOpenChange: (isOpen: boolean) => void;
	onRemove?: () => void;
}) {
	const icon = children(() => props.pill.icon);
	const formattedValue = children(() => props.pill.formattedValue);

	// created inside the overlay, which hands it the trigger props
	const trigger = () => (
		<WithTriggerProps>
			{(triggerProps) => (
				<button
					type="button"
					class={styles.trigger}
					data-active={String(!isNullish(formattedValue()))}
					data-testid={props.pill.testId}
					{...triggerProps}
				>
					{icon() ? <span class={styles.icon}>{icon()}</span> : null}
					<span>{props.pill.name}</span>
					{!isNullish(formattedValue()) ? (
						<span class={styles.value}>{formattedValue()}</span>
					) : null}
					<ChevronDown class={styles.chevron} />
				</button>
			)}
		</WithTriggerProps>
	);

	return (
		<div class={styles.pill}>
			<Show
				when={!props.showLogInPrompt}
				fallback={<LogInPopover>{trigger()}</LogInPopover>}
			>
				<SendouPopover
					isOpen={props.isOpen}
					onOpenChange={(isOpen) => props.onOpenChange(isOpen)}
					popoverClassName={clsx(styles.popover, props.pill.popoverClassName)}
					trigger={trigger()}
				>
					{props.pill.popover}
				</SendouPopover>
			</Show>
			{props.onRemove ? (
				<button
					type="button"
					class={styles.removeButton}
					aria-label={`Remove ${props.pill.name} filter`}
					onClick={() => props.onRemove?.()}
					data-testid={
						props.pill.testId ? `${props.pill.testId}-remove` : undefined
					}
				>
					<X />
				</button>
			) : null}
		</div>
	);
}

function AddFilterMenu(props: {
	pills: FilterBarPill[];
	isLoggedIn: boolean;
	onAdd: (pill: FilterBarPill) => void;
}) {
	const { t } = useTranslation();

	// created inside the overlay, which hands it the trigger props
	const trigger = () => (
		<WithTriggerProps>
			{(triggerProps) => (
				<button
					type="button"
					class={styles.trigger}
					data-testid="add-filter-button"
					{...triggerProps}
				>
					<Plus class={styles.plus} />
					<span>{t("filterBar.addFilter")}</span>
				</button>
			)}
		</WithTriggerProps>
	);

	return (
		<div class={styles.pill}>
			<Show
				when={props.isLoggedIn}
				fallback={<LogInPopover>{trigger()}</LogInPopover>}
			>
				<SendouMenu trigger={trigger()}>
					<For each={props.pills}>
						{(pill) => (
							<SendouMenuItem
								icon={pill.icon}
								onAction={() => props.onAdd(pill)}
								data-testid={
									pill.testId ? `menu-item-${pill.testId}` : undefined
								}
							>
								{pill.name}
							</SendouMenuItem>
						)}
					</For>
				</SendouMenu>
			</Show>
		</div>
	);
}

function isNullish(value: unknown) {
	return value === null || value === undefined;
}
