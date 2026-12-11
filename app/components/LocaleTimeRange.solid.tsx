// twin-of: LocaleTimeRange.tsx@6852c5577454
import { useDateTimeFormat } from "~/hooks/intl/useDateTimeFormat";
import { databaseTimestampToDate } from "~/utils/dates";

interface LocaleTimeRangeProps {
	/** `Date` or database timestamp */
	from: Date | number;
	/** `Date` or database timestamp */
	to: Date | number;
	options: Intl.DateTimeFormatOptions;
	class?: string;
	/** defaults to block */
	inline?: boolean;
	/** The date is built from local date parts, see `useDateTimeFormat` */
	wallClock?: boolean;
	"data-testid"?: string;
}

/**
 * Date range via `Intl.DateTimeFormat.formatRange` (locale-aware separators, shared parts
 * collapsed). Before the locale preference has loaded (SSR) the text is `invisible` but still
 * reserves one line of height to avoid layout shift.
 */
export function LocaleTimeRange(props: LocaleTimeRangeProps) {
	const { formatter, isLoaded } = useDateTimeFormat(() => props.options, {
		wallClock: () => props.wallClock,
	});

	const fromDate = () =>
		typeof props.from === "number"
			? databaseTimestampToDate(props.from)
			: props.from;
	const toDate = () =>
		typeof props.to === "number" ? databaseTimestampToDate(props.to) : props.to;

	return (
		<span
			data-testid={props["data-testid"]}
			// a string, so that no class left renders `class=""` as React's `clsx` result did
			class={[
				props.inline ? null : "block",
				isLoaded() ? null : "invisible",
				props.class,
			]
				.filter(Boolean)
				.join(" ")}
		>
			{formatter().formatRange(fromDate(), toDate())}
		</span>
	);
}
