import { TimePopover } from "~/components/TimePopover";

interface MatchBannerScheduledTimeProps {
	time: Temporal.Instant;
}

export function MatchBannerScheduledTime(props: MatchBannerScheduledTimeProps) {
	return (
		<TimePopover
			date={props.time}
			options={{
				weekday: "short",
				year: "numeric",
				month: "numeric",
				day: "numeric",
				hour: "numeric",
				minute: "numeric",
			}}
			class="font-semi-bold"
		/>
	);
}
