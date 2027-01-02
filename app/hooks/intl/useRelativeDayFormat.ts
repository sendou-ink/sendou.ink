import { useDateTimeFormat } from "~/hooks/intl/useDateTimeFormat";
import { useTranslation } from "~/modules/i18n/useTranslation";
import {
	calendarDaysFrom,
	epochMilliseconds,
	type PointInTime,
} from "~/utils/dates";

/**
 * Formats dates relative to the viewer's current day ("Today", "Tomorrow") in the site language,
 * falling back to a short date for any other day. The format functions are reactive (call them in
 * JSX or a memo), `isLoaded` is an accessor.
 */
export function useRelativeDayFormat() {
	const { i18n } = useTranslation();
	const {
		formatter: timeFormatter,
		timeZone,
		isLoaded,
	} = useDateTimeFormat({
		hour: "numeric",
		minute: "numeric",
	});
	const { formatter: dateTimeFormatter } = useDateTimeFormat({
		month: "numeric",
		day: "numeric",
		hour: "numeric",
		minute: "numeric",
	});

	/** "Today" / "Tomorrow", null for any other day */
	const relativeDayLabel = (time: PointInTime) => {
		const daysFromToday = calendarDaysFrom(
			Temporal.Now.instant(),
			Temporal.Instant.fromEpochMilliseconds(epochMilliseconds(time)),
			timeZone(),
		);
		if (daysFromToday !== 0 && daysFromToday !== 1) return null;

		const rtf = new Intl.RelativeTimeFormat(i18n.language, { numeric: "auto" });
		const str = rtf.format(daysFromToday, "day");
		return str.charAt(0).toUpperCase() + str.slice(1);
	};

	/** "Today, 18:00" or a short date time */
	const formatRelativeDate = (time: PointInTime) => {
		const dayLabel = relativeDayLabel(time);

		if (dayLabel) {
			return `${dayLabel}, ${timeFormatter().format(time)}`;
		}

		return dateTimeFormatter().format(time);
	};

	return { relativeDayLabel, formatRelativeDate, isLoaded };
}
