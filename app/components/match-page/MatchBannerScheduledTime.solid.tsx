// twin-of: MatchBannerScheduledTime.tsx@4f37fc1ed94d
import { TimePopover } from "~/components/TimePopover";

interface MatchBannerScheduledTimeProps {
	time: Date;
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
