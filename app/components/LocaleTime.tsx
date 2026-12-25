import { useDateTimeFormat } from "~/hooks/intl/useDateTimeFormat";
import { databaseTimestampToDate } from "~/utils/dates";

interface LocaleTimeProps {
	/** `Date` or database timestamp */
	date: Date | number;
	options: Intl.DateTimeFormatOptions;
	class?: string;
	/** defaults to block */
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

	const dateObject = () =>
		typeof props.date === "number"
			? databaseTimestampToDate(props.date)
			: props.date;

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
