// twin-of: ScheduleWeekDialog.tsx@e3902a7c21c1
import { For } from "solid-js";
import { SendouDialog } from "~/components/elements/Dialog";
import { useDateTimeFormat } from "~/hooks/intl/useDateTimeFormat";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { useSearchParamsTyped } from "~/modules/search-params/hooks";
import { scheduleWeekSearchParams } from "../availability-search-params";
import type { ScheduleWeekView } from "../availability-types";
import { ScheduleDayCell } from "./ScheduleDayCell";
import styles from "./ScheduleWeekDialog.module.css";
import { WeekToggle } from "./WeekToggle";

/** One person's reportable weeks as a read-only day-by-day list of their free time. */
export function ScheduleWeekDialog(props: {
	username: string;
	weeks: Array<ScheduleWeekView>;
	onClose: () => void;
}) {
	const { t } = useTranslation(["schedule"]);
	const [params, setParams] = useSearchParamsTyped(scheduleWeekSearchParams);
	const { formatter: headingFormatter } = useDateTimeFormat({
		month: "short",
		day: "numeric",
	});

	const shownWeek = () =>
		props.weeks.find((candidate) => candidate.week === params().week) ??
		props.weeks[0];

	return (
		<SendouDialog
			heading={t("schedule:friends.availabilityOf", { name: props.username })}
			onClose={props.onClose}
			isDismissable
		>
			<div class="stack md">
				<div class={styles.header}>
					<span class={styles.weekLabel}>
						{t("schedule:team.weekHeading", { week: shownWeek().weekNumber })} ·{" "}
						{headingFormatter().formatRange(
							shownWeek().days[0].noonAt,
							shownWeek().days[6].noonAt,
						)}
					</span>
					<WeekToggle
						name="friend-schedule-week"
						value={params().week}
						onChange={(value) => setParams({ week: value })}
					/>
				</div>
				{shownWeek().reported ? (
					<WeekDays week={shownWeek()} />
				) : (
					<div class="text-lighter text-sm" data-testid="schedule-no-week">
						{t("schedule:team.noSchedule")}
					</div>
				)}
			</div>
		</SendouDialog>
	);
}

function WeekDays(props: { week: ScheduleWeekView }) {
	const { formatter: dayFormatter } = useDateTimeFormat({
		weekday: "short",
		day: "numeric",
	});

	return (
		<ul class={styles.days} data-testid="schedule-week-days">
			<For each={props.week.days} keyed={(day) => day.noonAt}>
				{(day) => (
					<li class={styles.day}>
						<span class={styles.dayLabel}>
							{dayFormatter().format(day().noonAt)}
						</span>
						<ScheduleDayCell reported ranges={day().ranges} />
					</li>
				)}
			</For>
		</ul>
	);
}
