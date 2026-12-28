import { useDateTimeFormat } from "~/hooks/intl/useDateTimeFormat";
import { databaseTimestampToDate } from "~/utils/dates";

interface LocaleTimeProps {
	/** `Date`, database timestamp or a calendar date without a time (`2026-12-27`), the same day everywhere */
	date: Date | number | string;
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
	const { formatter, isLoaded } = useDateTimeFormat(
		() =>
			typeof props.date === "string"
				? { ...props.options, timeZone: "UTC" }
				: props.options,
		{ wallClock: () => props.wallClock },
	);

	const dateObject = () => {
		if (typeof props.date === "number") {
			return databaseTimestampToDate(props.date);
		}

		return typeof props.date === "string" ? new Date(props.date) : props.date;
	};

	return (
		<time
			data-testid={props["data-testid"]}
			datetime={dateObject().toISOString()}
			class={[
				props.inline ? null : "block",
				isLoaded() ? null : "invisible",
				props.class,
			]
				.filter(Boolean)
				.join(" ")}
		>
			{formatter().format(dateObject())}
		</time>
	);
}
