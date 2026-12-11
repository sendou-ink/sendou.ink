// twin-of: TrophiesSelector.tsx@f8b14349d02d
import type { JSX } from "@solidjs/web";
import { createMemo, createUniqueId, For } from "solid-js";
import { SendouButton } from "~/components/elements/Button";
import { Trash } from "~/components/icons/lucide";
import {
	createSortable,
	SORTABLE_KEYBOARD_INSTRUCTIONS,
} from "~/components/sortable";
import { useTranslation } from "~/modules/i18n/useTranslation";
import styles from "./TrophiesSelector.module.css";
import { Trophy, TrophyContextProvider } from "./Trophy";
import type { TrophyDisplayProps } from "./TrophyDisplay";

type TrophyItem = TrophyDisplayProps["trophies"][number];

export function TrophiesSelector(
	props: {
		/** Id of the trophy select, for an outside `<label for>`. */
		id?: string;
		options: TrophyDisplayProps["trophies"];
		selectedTrophies: number[];
		onChange: (newTrophies: number[]) => void;
		onBlur?: () => void;
		maxCount?: number;
	} & Pick<
		JSX.AriaAttributes,
		"aria-describedby" | "aria-invalid" | "aria-errormessage"
	>,
) {
	const { t } = useTranslation(["common"]);
	const instructionsId = `${createUniqueId()}-sort-instructions`;

	const selectedTrophiesInOrder = createMemo(() =>
		props.selectedTrophies
			.map((id) => props.options.find((trophy) => trophy.id === id))
			.filter((trophy): trophy is TrophyItem => trophy !== undefined),
	);

	const selectableTrophies = createMemo(() =>
		props.options.filter(
			(trophy) => !props.selectedTrophies.includes(trophy.id),
		),
	);

	const handleRemove = (trophyId: number) => {
		props.onChange(props.selectedTrophies.filter((id) => id !== trophyId));
	};

	const sortable = createSortable({
		ids: () => selectedTrophiesInOrder().map((trophy) => trophy.id),
		onChange: (newOrder) => props.onChange(newOrder),
	});

	return (
		<div class="stack md">
			{selectedTrophiesInOrder().length > 0 ? (
				<TrophyContextProvider>
					<ul ref={sortable.listRef} class={styles.list}>
						<For each={selectedTrophiesInOrder()}>
							{(trophy, index) => (
								// biome-ignore lint/a11y/useSemanticElements: the sortable item attributes of @dnd-kit, which the React version renders
								// biome-ignore lint/a11y/useFocusableInteractive: tabindex is set
								<li
									ref={(element) => sortable.itemRef(element, trophy.id)}
									style={sortable.itemStyle(index())}
									class={[
										styles.item,
										{ [styles.isDragging]: sortable.isDragging(trophy.id) },
									]}
									// biome-ignore lint/a11y/noNoninteractiveElementToInteractiveRole: the sortable item attributes of @dnd-kit, which the React version renders
									role="button"
									tabindex={0}
									aria-disabled="false"
									aria-pressed={
										sortable.isDragging(trophy.id) ? "true" : undefined
									}
									aria-roledescription="sortable"
									aria-describedby={instructionsId}
								>
									<button
										type="button"
										class={styles.dragHandle}
										aria-label="Drag to reorder"
										onPointerDown={(event) =>
											sortable.startPointerDrag(event, trophy.id)
										}
										onKeyDown={(event) =>
											sortable.handleKeyDown(event, trophy.id)
										}
										onBlur={() => sortable.handleBlur()}
									>
										☰
									</button>
									<div class={styles.preview}>
										<Trophy model={trophy.model} code={trophy.code} preview />
									</div>
									<span class={[styles.name, "truncate"]}>{trophy.name}</span>
									<SendouButton
										variant="minimal-destructive"
										size="small"
										icon={<Trash />}
										aria-label="Remove"
										onClick={() => handleRemove(trophy.id)}
									/>
								</li>
							)}
						</For>
					</ul>
					<span id={instructionsId} hidden>
						{SORTABLE_KEYBOARD_INSTRUCTIONS}
					</span>
				</TrophyContextProvider>
			) : (
				<div class="text-lighter text-md font-bold">
					{t("common:trophies.selector.none")}
				</div>
			)}
			{props.options.length === 0 ? (
				<div class="text-warning text-xs">
					{t("common:trophies.selector.noneAvailable")}
				</div>
			) : (
				<select
					id={props.id}
					aria-describedby={props["aria-describedby"]}
					aria-invalid={props["aria-invalid"]}
					aria-errormessage={props["aria-errormessage"]}
					onBlur={() => props.onBlur?.()}
					onChange={(e) =>
						props.onChange([
							...props.selectedTrophies,
							Number(e.currentTarget.value),
						])
					}
					disabled={Boolean(
						props.maxCount && props.selectedTrophies.length >= props.maxCount,
					)}
					data-testid="trophies-selector"
				>
					<option>{t("common:trophies.selector.select")}</option>
					<For each={selectableTrophies()}>
						{(trophy) => <option value={trophy.id}>{trophy.name}</option>}
					</For>
				</select>
			)}
		</div>
	);
}
