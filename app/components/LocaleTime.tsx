import {
	type FormattableTime,
	isCalendarTime,
	useDateTimeFormat,
} from "~/hooks/intl/useDateTimeFormat";
import { epochMilliseconds } from "~/utils/dates";

interface LocaleTimeProps {
	/** A `string` is a calendar date without a time (`2026-12-27`), the same day everywhere */
	date: FormattableTime | string;
	options: Intl.DateTimeFormatOptions;
	class?: string;
	inline?: boolean;
	/** The date is built from local date parts, see `useDateTimeFormat` */
	wallClock?: boolean;
	"data-testid"?: string;
}

/**
 * `<time>` formatted per the user's locale preferences. Before the preference has loaded (SSR)
 * the text is `invisible` but still reserves one line of height to avoid layout shift.
 */
export function LocaleTime(props: LocaleTimeProps) {
	const { formatter, isLoaded } = useDateTimeFormat(() => props.options, {
		wallClock: () => props.wallClock,
	});

	const time = () =>
		typeof props.date === "string"
			? Temporal.PlainDate.from(props.date)
			: props.date;

	return (
		<time
			data-testid={props["data-testid"]}
			datetime={machineReadable(time())}
			class={[
				props.inline ? null : "block",
				isLoaded() ? null : "invisible",
				props.class,
			]
				.filter(Boolean)
				.join(" ")}
		>
			{formatter().format(time())}
		</time>
	);
}

function machineReadable(time: FormattableTime) {
	return isCalendarTime(time)
		? time.toString()
		: new Date(epochMilliseconds(time)).toISOString();
}
