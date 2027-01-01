import { createMemo, Show } from "solid-js";
import { useVenueTimeFormat } from "~/hooks/intl/useVenueTimeFormat";
import { epochMilliseconds, type PointInTime } from "~/utils/dates";
import { LocaleTime } from "./LocaleTime";
import { LocaleTimeRange } from "./LocaleTimeRange";
import styles from "./VenueLocaleTime.module.css";

/**
 * `LocaleTime` of an event: a LAN's in its venue's zone ("10:00 local") with the viewer's own underneath (or after
 * it in brackets when `inline`) when it reads differently. With `to` it's a range like `LocaleTimeRange`. An online
 * event (no `venueTimezone`) renders a plain `LocaleTime` / `LocaleTimeRange`.
 */
export function VenueLocaleTime(props: {
	date: PointInTime;
	/** End of the range */
	to?: PointInTime;
	options: Intl.DateTimeFormatOptions;
	venueTimezone: string | null | undefined;
	class?: string;
	inline?: boolean;
}) {
	const { format, formatRange, isLoaded } = useVenueTimeFormat(
		() => props.options,
		() => props.venueTimezone,
	);

	const formatted = createMemo(
		() =>
			props.to === undefined
				? format(props.date)
				: formatRange(props.date, props.to),
		{ lazy: true },
	);

	return (
		<Show
			when={props.venueTimezone}
			fallback={
				props.to === undefined ? (
					<LocaleTime
						date={props.date}
						options={props.options}
						class={props.class}
						inline={props.inline}
					/>
				) : (
					<LocaleTimeRange
						from={props.date}
						to={props.to}
						options={props.options}
						class={props.class}
						inline={props.inline}
					/>
				)
			}
		>
			<time
				datetime={new Date(epochMilliseconds(props.date)).toISOString()}
				class={[
					{ [styles.container]: !props.inline, invisible: !isLoaded() },
					props.class,
				]}
			>
				<span>{formatted().venue}</span>
				{formatted().viewer ? (
					props.inline ? (
						` (${formatted().viewer})`
					) : (
						<span class={styles.viewerTime}>{formatted().viewer}</span>
					)
				) : null}
			</time>
		</Show>
	);
}
