// twin-of: BadgesSelector.tsx@637f42cd6585
import type { JSX } from "@solidjs/web";
import { createMemo, For } from "solid-js";
import {
	BadgeDisplay,
	type BadgeDisplayProps,
} from "~/features/badges/components/BadgeDisplay";
import { useTranslation } from "~/modules/i18n/useTranslation";

export function BadgesSelector(
	props: {
		/** Id of the badge select, for an outside `<label for>`. */
		id?: string;
		options: BadgeDisplayProps["badges"];
		selectedBadges: number[];
		onChange: (newBadges: number[]) => void;
		onBlur?: () => void;
		maxCount?: number;
		disabled?: boolean;
	} & Pick<
		JSX.AriaAttributes,
		"aria-describedby" | "aria-invalid" | "aria-errormessage"
	>,
) {
	const { t } = useTranslation(["common"]);

	const selectedBadgesInOrder = createMemo(() =>
		props.options
			.filter((badge) => props.selectedBadges.includes(badge.id))
			.sort((a, b) => {
				const aIdx = props.selectedBadges.indexOf(a.id);
				const bIdx = props.selectedBadges.indexOf(b.id);

				return aIdx - bIdx;
			}),
	);

	const selectableBadges = createMemo(() =>
		props.options.filter((badge) => !props.selectedBadges.includes(badge.id)),
	);

	return (
		<div class="stack md">
			{props.selectedBadges.length > 0 ? (
				<BadgeDisplay
					badges={selectedBadgesInOrder()}
					onChange={props.disabled ? undefined : props.onChange}
				/>
			) : (
				<div class="text-lighter text-md font-bold">
					{t("common:badges.selector.none")}
				</div>
			)}
			{props.options.length === 0 ? (
				<div class="text-warning text-xs">
					{t("common:badges.selector.noneAvailable")}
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
							...props.selectedBadges,
							Number(e.currentTarget.value),
						])
					}
					disabled={
						props.disabled ||
						Boolean(
							props.maxCount && props.selectedBadges.length >= props.maxCount,
						)
					}
					data-testid="badges-selector"
				>
					<option>{t("common:badges.selector.select")}</option>
					<For each={selectableBadges()} keyed={(badge) => badge.id}>
						{(badge) => (
							<option value={badge().id}>{badge().displayName}</option>
						)}
					</For>
				</select>
			)}
		</div>
	);
}
