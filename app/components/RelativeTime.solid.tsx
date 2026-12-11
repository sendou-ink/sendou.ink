// twin-of: RelativeTime.tsx@e825fde61bba
import type { JSX } from "@solidjs/web";
import { useDateTimeFormat } from "~/hooks/intl/useDateTimeFormat";

export function RelativeTime(props: {
	children: JSX.Element;
	timestamp: number;
}) {
	const { formatter } = useDateTimeFormat({
		hour: "numeric",
		minute: "numeric",
		day: "numeric",
		month: "numeric",
		timeZoneName: "short",
	});

	return (
		<abbr title={formatter().format(new Date(props.timestamp)) ?? undefined}>
			{props.children}
		</abbr>
	);
}
