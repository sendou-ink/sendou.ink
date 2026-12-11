// twin-of: ScheduleDayCell.tsx@78f037598dd2
import { tz } from "@date-fns/tz";
import { isSameDay } from "date-fns";
import { For } from "solid-js";
import { Flag } from "~/components/icons/lucide";
import { useDateTimeFormat } from "~/hooks/intl/useDateTimeFormat";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { databaseTimestampToDate } from "~/utils/dates";
import type { BusyBlock, TimeRange } from "../availability-types";
import styles from "./ScheduleDayCell.module.css";

/**
 * One day of one person's week: free ranges plus, where shown, commitments and the day note.
 * Shared by the team schedule grid and the single person week view so they cannot drift apart.
 */
export function ScheduleDayCell(props: {
	/** False when they have not filled the week in at all, which reads differently from being unavailable. */
	reported: boolean;
	ranges: Array<TimeRange>;
	busy?: Array<BusyBlock>;
	note?: string;
}) {
	const { t } = useTranslation(["schedule"]);
	const rangeText = useRangeText();

	const busy = () => props.busy ?? [];
	const busyName = (block: BusyBlock) =>
		block.name ?? t("schedule:commitment.scrim");

	return (
		<div class={styles.content}>
			{!props.reported ? (
				<span class={styles.unknown} title={t("schedule:team.noSchedule")}>
					?
				</span>
			) : props.ranges.length === 0 && busy().length === 0 ? (
				<span
					class={styles.unavailable}
					title={t("schedule:team.notAvailable")}
				>
					—
				</span>
			) : (
				<For each={props.ranges} keyed={(range) => range.startsAt}>
					{(range) => (
						<div class={styles.range} data-testid="schedule-range">
							{rangeText(range())}
						</div>
					)}
				</For>
			)}
			<For each={busy()} keyed={false}>
				{(block) => (
					<div
						class={styles.busy}
						title={busyName(block())}
						data-testid="schedule-busy"
					>
						<span class={styles.busyTime}>{rangeText(block())}</span>
						<span class={styles.busyName}>{busyName(block())}</span>
					</div>
				)}
			</For>
			{props.note ? (
				<span title={props.note}>
					<Flag class={styles.noteFlag} size={12} aria-hidden="true" />
				</span>
			) : null}
		</div>
	);
}

/**
 * Times only: `formatRange` expands to full dates across days, so a range crossing midnight formats its ends separately.
 * Call the returned function in JSX or a memo so it follows the formatter.
 */
export function useRangeText() {
	const { formatter, timeZone } = useDateTimeFormat({
		hour: "numeric",
		minute: "2-digit",
	});

	return (range: TimeRange) => {
		const zone = timeZone();

		return isSameDay(
			databaseTimestampToDate(range.startsAt),
			databaseTimestampToDate(range.endsAt),
			{ in: zone ? tz(zone) : undefined },
		)
			? formatter().formatRange(range.startsAt, range.endsAt)
			: `${formatter().format(range.startsAt)} – ${formatter().format(range.endsAt)}`;
	};
}
