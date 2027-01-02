import type { JSX } from "@solidjs/web";
import { useDateTimeFormat } from "~/hooks/intl/useDateTimeFormat";

export function RelativeTime(props: {
	children: JSX.Element;
	time: Temporal.Instant;
}) {
	const { formatter } = useDateTimeFormat({
		hour: "numeric",
		minute: "numeric",
		day: "numeric",
		month: "numeric",
		timeZoneName: "short",
	});

	return (
		<abbr title={formatter().format(props.time) ?? undefined}>
			{props.children}
		</abbr>
	);
}
