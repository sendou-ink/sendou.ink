import {
	type FormattableTime,
	useDateTimeFormat,
} from "~/hooks/intl/useDateTimeFormat";

interface LocaleTimeRangeProps {
	from: FormattableTime;
	to: FormattableTime;
	options: Intl.DateTimeFormatOptions;
	class?: string;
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

	return (
		<span
			data-testid={props["data-testid"]}
			class={[
				props.inline ? null : "block",
				isLoaded() ? null : "invisible",
				props.class,
			]
				.filter(Boolean)
				.join(" ")}
		>
			{formatter().formatRange(props.from, props.to)}
		</span>
	);
}
