import { Show } from "solid-js";
import { LocaleTime } from "~/components/LocaleTime";
import { LocaleTimeRange } from "~/components/LocaleTimeRange";

const FORMAT_OPTIONS: Intl.DateTimeFormatOptions = {
	month: "numeric",
	year: "2-digit",
	day: "numeric",
	hour: "numeric",
	minute: "numeric",
};

const CLASS_NAME = "text-lighter font-semi-bold";

interface MatchBannerStartedAtProps {
	time: Temporal.Instant;
	/** shown as a range together with the start time */
	endTime?: Temporal.Instant | null;
}

export function MatchBannerStartedAt(props: MatchBannerStartedAtProps) {
	return (
		<Show
			when={props.endTime}
			fallback={
				<LocaleTime
					date={props.time}
					options={FORMAT_OPTIONS}
					class={CLASS_NAME}
					inline
				/>
			}
		>
			{(endTime) => (
				<LocaleTimeRange
					from={props.time}
					to={endTime()}
					options={FORMAT_OPTIONS}
					class={CLASS_NAME}
					inline
				/>
			)}
		</Show>
	);
}
