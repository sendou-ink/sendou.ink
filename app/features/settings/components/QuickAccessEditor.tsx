import { createMemo, createOptimistic, createUniqueId, For } from "solid-js";
import { SendouButton } from "~/components/elements/Button";
import { FormMessage } from "~/components/FormMessage";
import { Plus, RotateCcw, Trash, X } from "~/components/icons/lucide";
import {
	NavShortcutImage,
	useNavGroupHeading,
	useNavShortcutLabel,
} from "~/components/layout/NavShortcutImage";
import * as NavShortcuts from "~/components/layout/NavShortcuts";
import { SortableDragHandle } from "~/components/SortableDragHandle";
import { createSortable } from "~/components/sortable";
import type { LoggedInUser } from "~/features/auth/core/user";
import { useLayoutData } from "~/features/layout/LayoutDataProvider";
import { useMutation } from "~/hooks/useMutation";
import { useTranslation } from "~/modules/i18n/useTranslation";
import * as mutations from "../api/settings-mutations";
import styles from "./QuickAccessEditor.module.css";

/** Picks and orders the icons next to the top nav's Menu, every change saved right away. */
export function QuickAccessEditor(props: { user: LoggedInUser }) {
	const { t } = useTranslation(["analyzer", "settings", "user"]);
	const headingOf = useNavGroupHeading();
	const labelOf = useNavShortcutLabel();
	const headingId = createUniqueId();
	const layoutData = useLayoutData();

	const [submitted, setSubmitted] = createOptimistic<{
		keys: NavShortcuts.Key[] | null;
	} | null>(null);
	const save = useMutation((keys: NavShortcuts.Key[] | null) => {
		setSubmitted({ keys });

		return mutations.updateQuickAccess(keys);
	});

	const savedKeys = () => {
		const pending = submitted();

		return pending
			? (pending.keys ?? undefined)
			: props.user.preferences.quickAccess;
	};
	const groups = createMemo(() =>
		NavShortcuts.groups({
			user: props.user,
			memberships: [
				...(layoutData.sidebar()?.teams ?? []),
				...(layoutData.sidebar()?.organizations ?? []),
			],
		}),
	);
	const shortcuts = createMemo(() =>
		NavShortcuts.quickAccess({ keys: savedKeys(), groups: groups() }),
	);
	const shownKeys = () => shortcuts().map((shortcut) => shortcut.key);
	/** What edits are made to: has the keys that can't be shown now too (an archived organization, the layout data failing to load). */
	const editedKeys = () => savedKeys() ?? shownKeys();
	const addableGroups = createMemo(() => {
		const added = new Set(shownKeys());

		return groups()
			.map((group) => ({
				...group,
				shortcuts: group.shortcuts.filter(
					(shortcut) => !added.has(shortcut.key),
				),
			}))
			.filter((group) => group.shortcuts.length > 0);
	});

	const sortable = createSortable({
		ids: shownKeys,
		layout: "grid",
		onReorder: (newOrder) => {
			const hiddenKeys = editedKeys().filter((key) => !newOrder.includes(key));
			void save([...newOrder, ...hiddenKeys]);
		},
	});

	return (
		<section class={styles.container} aria-labelledby={headingId}>
			<div>
				<div class={styles.header}>
					<h3 id={headingId} class={styles.heading}>
						{t("settings:quickAccess.title")}
					</h3>
					<div class={styles.headerActions}>
						<SendouButton
							variant="minimal"
							size="small"
							icon={<RotateCcw />}
							isDisabled={savedKeys() === undefined}
							onClick={() => void save(null)}
						>
							{t("user:builds.sorting.backToDefaults")}
						</SendouButton>
						<SendouButton
							variant="minimal-destructive"
							size="small"
							icon={<Trash />}
							isDisabled={shortcuts().length === 0}
							onClick={() => void save([])}
						>
							{t("analyzer:comp.removeAll")}
						</SendouButton>
					</div>
				</div>
				<FormMessage type="info">
					{t("settings:quickAccess.explanation")}
				</FormMessage>
			</div>

			{shortcuts().length === 0 ? (
				<div class={styles.empty}>{t("settings:quickAccess.empty")}</div>
			) : (
				<ol class={styles.shortcuts} data-testid="quick-access-selected">
					<For each={shortcuts()} keyed={(shortcut) => shortcut.key}>
						{(shortcut) => (
							<SortableShortcut
								shortcut={shortcut()}
								label={labelOf(shortcut())}
								sortable={sortable}
								onRemove={() =>
									void save(
										editedKeys().filter((key) => key !== shortcut().key),
									)
								}
							/>
						)}
					</For>
				</ol>
			)}
			<sortable.Accessibility />

			<For each={addableGroups()} keyed={(group) => group.name}>
				{(group) => (
					<div class={styles.addGroup}>
						<h4 class={styles.addGroupHeading}>{headingOf(group())}</h4>
						<div class={styles.shortcuts}>
							<For each={group().shortcuts} keyed={(shortcut) => shortcut.key}>
								{(shortcut) => (
									<button
										type="button"
										class={styles.addButton}
										title={labelOf(shortcut())}
										onClick={() => void save([...editedKeys(), shortcut().key])}
										data-testid={`add-quick-access-${shortcut().key}`}
									>
										<NavShortcutImage
											shortcut={shortcut()}
											class={styles.image}
										/>
										<span class="truncate">{labelOf(shortcut())}</span>
										<Plus class={styles.addIcon} aria-hidden="true" />
									</button>
								)}
							</For>
						</div>
					</div>
				)}
			</For>
		</section>
	);
}

function SortableShortcut(props: {
	shortcut: NavShortcuts.Shortcut;
	label: string;
	sortable: ReturnType<typeof createSortable<NavShortcuts.Key>>;
	onRemove: () => void;
}) {
	const { t } = useTranslation(["common"]);
	const key = () => props.shortcut.key;

	return (
		<li
			ref={(element) => props.sortable.itemRef(element, key())}
			style={props.sortable.itemStyle(key())}
			class={[
				styles.shortcut,
				{ [styles.isDragging]: props.sortable.isDragging(key()) },
			]}
		>
			<SortableDragHandle
				id={key()}
				label={props.label}
				sortable={props.sortable}
			/>
			<NavShortcutImage shortcut={props.shortcut} class={styles.image} />
			<span class="truncate" title={props.label}>
				{props.label}
			</span>
			<SendouButton
				variant="minimal-destructive"
				size="miniscule"
				shape="square"
				class={styles.removeButton}
				icon={<X />}
				aria-label={`${t("common:actions.remove")} ${props.label}`}
				onClick={() => props.onRemove()}
			/>
		</li>
	);
}
