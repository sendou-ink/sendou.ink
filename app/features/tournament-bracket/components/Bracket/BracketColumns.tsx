import type { JSX } from "@solidjs/web";
import { ChevronsRight } from "~/components/icons/lucide";
import { useTranslation } from "~/modules/i18n/useTranslation";
import styles from "./BracketColumns.module.css";

/** Rounds side by side, with `paged` below 600px a strip swiped through a round at a time, see `useRoundPager`. */
export function BracketColumns(props: {
	roundCount: number;
	paged?: boolean;
	children: JSX.Element;
	ref?: (el: HTMLDivElement) => void;
}) {
	return (
		<div
			ref={(el) => props.ref?.(el)}
			class={[
				styles.elimContainer,
				{ [styles.elimContainerPaged]: Boolean(props.paged) },
			]}
			style={{ "--round-count": String(props.roundCount) }}
		>
			{props.children}
		</div>
	);
}

export function BracketColumn(props: {
	roundId?: number;
	/** Below 600px a round left of the one in focus, a plain list not taking up height, see `useRoundPager`. */
	isBeforeFocus?: boolean;
	/** Characters in the longest label of where teams leaving the bracket go, shown right of the round's matches. 0 = no labels. */
	longestExitLabelLength?: number;
	children: JSX.Element;
}) {
	const longestExitLabelLength = () => props.longestExitLabelLength ?? 0;

	return (
		<div
			class={[
				styles.elimRoundColumn,
				{
					[styles.elimRoundColumnWithExits]: longestExitLabelLength() > 0,
					[styles.elimRoundColumnBeforeFocus]: Boolean(props.isBeforeFocus),
				},
			]}
			style={
				longestExitLabelLength() > 0
					? { "--exit-label-length": String(longestExitLabelLength()) }
					: undefined
			}
			data-round-id={props.roundId}
			data-testid="round-column"
			data-before-focus={props.isBeforeFocus ? "true" : undefined}
		>
			{props.children}
		</div>
	);
}

/** Stands in for rounds hidden as finished (see `EliminationLayout`), pressing it shows them again. */
export function BracketCollapsedRounds(props: {
	count: number;
	onExpand?: () => void;
}) {
	const { t } = useTranslation(["tournament"]);

	return (
		<button
			type="button"
			class={styles.collapsedRounds}
			onClick={() => props.onExpand?.()}
			disabled={!props.onExpand}
			title={t("tournament:bracket.rounds.expand")}
			data-testid="collapsed-rounds"
		>
			<ChevronsRight class={styles.collapsedRoundsIcon} />
			<span class={styles.collapsedRoundsLabel}>
				{t("tournament:bracket.rounds.collapsed", { count: props.count })}
			</span>
		</button>
	);
}

export function BracketColumnMatches(props: {
	/** pulls the column up so a first round starting with a bye stays aligned */
	topBye?: boolean;
	children: JSX.Element;
}) {
	return (
		<div
			class={[
				styles.elimRoundMatchesContainer,
				{ [styles.elimRoundMatchesContainerTopBye]: Boolean(props.topBye) },
			]}
		>
			{props.children}
		</div>
	);
}
