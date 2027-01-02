import {
	type FormattableTime,
	useDateTimeFormat,
} from "~/hooks/intl/useDateTimeFormat";
import { isoString } from "~/utils/dates";

interface LocaleTimeProps {
	date: FormattableTime;
	options: Intl.DateTimeFormatOptions;
	class?: string;
	inline?: boolean;
	"data-testid"?: string;
}

/**
 * `<time>` formatted per the user's locale preferences. Before the preference has loaded (SSR)
 * the text is `invisible` but still reserves one line of height to avoid layout shift.
 */
export function LocaleTime(props: LocaleTimeProps) {
	const { formatter, isLoaded } = useDateTimeFormat(() => props.options);

	return (
		<time
			data-testid={props["data-testid"]}
			datetime={machineReadable(props.date)}
			class={[
				props.inline ? null : "block",
				isLoaded() ? null : "invisible",
				props.class,
			]
				.filter(Boolean)
				.join(" ")}
		>
			{formatter().format(props.date)}
		</time>
	);
}

function machineReadable(time: FormattableTime) {
	return time instanceof Temporal.Instant ? isoString(time) : time.toString();
}
