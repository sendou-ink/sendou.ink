import clsx from "clsx";
import { ChevronsRight } from "lucide-react";
import type * as React from "react";
import { useTranslation } from "react-i18next";
import styles from "./BracketColumns.module.css";

/** Rounds side by side, with `paged` below 600px a strip swiped through a round at a time, see `useRoundPager`. */
export function BracketColumns({
	roundCount,
	paged = false,
	children,
	ref,
}: {
	roundCount: number;
	paged?: boolean;
	children: React.ReactNode;
	ref?: React.Ref<HTMLDivElement>;
}) {
	return (
		<div
			ref={ref}
			className={clsx(styles.elimContainer, {
				[styles.elimContainerPaged]: paged,
			})}
			style={{ "--round-count": roundCount } as React.CSSProperties}
		>
			{children}
		</div>
	);
}

export function BracketColumn({
	roundId,
	isBeforeFocus = false,
	longestExitLabelLength = 0,
	children,
}: {
	roundId?: number;
	/** Below 600px a round left of the one in focus, a plain list not taking up height, see `useRoundPager`. */
	isBeforeFocus?: boolean;
	/** Characters in the longest label of where teams leaving the bracket go, shown right of the round's matches. 0 = no labels. */
	longestExitLabelLength?: number;
	children: React.ReactNode;
}) {
	return (
		<div
			className={clsx(styles.elimRoundColumn, {
				[styles.elimRoundColumnWithExits]: longestExitLabelLength > 0,
				[styles.elimRoundColumnBeforeFocus]: isBeforeFocus,
			})}
			style={
				longestExitLabelLength > 0
					? ({
							"--exit-label-length": longestExitLabelLength,
						} as React.CSSProperties)
					: undefined
			}
			data-round-id={roundId}
			data-testid="round-column"
			data-before-focus={isBeforeFocus || undefined}
		>
			{children}
		</div>
	);
}

/** Stands in for rounds hidden as finished (see `EliminationLayout`), pressing it shows them again. */
export function BracketCollapsedRounds({
	count,
	onExpand,
}: {
	count: number;
	onExpand?: () => void;
}) {
	const { t } = useTranslation(["tournament"]);

	return (
		<button
			type="button"
			className={styles.collapsedRounds}
			onClick={onExpand}
			disabled={!onExpand}
			title={t("tournament:bracket.rounds.expand")}
			data-testid="collapsed-rounds"
		>
			<ChevronsRight className={styles.collapsedRoundsIcon} />
			<span className={styles.collapsedRoundsLabel}>
				{t("tournament:bracket.rounds.collapsed", { count })}
			</span>
		</button>
	);
}

export function BracketColumnMatches({
	topBye,
	children,
}: {
	/** pulls the column up so a first round starting with a bye stays aligned */
	topBye?: boolean;
	children: React.ReactNode;
}) {
	return (
		<div
			className={clsx(styles.elimRoundMatchesContainer, {
				[styles.elimRoundMatchesContainerTopBye]: topBye,
			})}
		>
			{children}
		</div>
	);
}
