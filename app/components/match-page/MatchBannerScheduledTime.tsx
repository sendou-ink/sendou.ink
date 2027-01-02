import { TimePopover } from "~/components/TimePopover";
import type { PointInTime } from "~/utils/dates";

interface MatchBannerScheduledTimeProps {
	time: PointInTime;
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
