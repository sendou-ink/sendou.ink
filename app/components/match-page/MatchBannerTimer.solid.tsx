// twin-of: MatchBannerTimer.tsx@9d1bbaf01ffb
import { Show } from "solid-js";
import { useHydrated } from "~/hooks/useHydrated";
import { useTranslation } from "~/modules/i18n/useTranslation";

const MAX_MINUTES = 60;

interface MatchBannerTimerProps {
	time: {
		currentMinutes: number;
		totalMinutes: number;
	};
}

export function MatchBannerTimer(props: MatchBannerTimerProps) {
	const isHydrated = useHydrated();
	const { i18n } = useTranslation();

	const minuteFormatter = () =>
		new Intl.NumberFormat(i18n.language, {
			style: "unit",
			unit: "minute",
			unitDisplay: "short",
		});
	const hourFormatter = () =>
		new Intl.NumberFormat(i18n.language, {
			style: "unit",
			unit: "hour",
			unitDisplay: "short",
		});

	const dateTime = (minutes: number) => `PT0H${minutes}M`;
	const displayValue = (minutes: number) =>
		minutes >= MAX_MINUTES
			? `${hourFormatter().format(1)}+`
			: minuteFormatter().format(minutes);

	return (
		<Show when={isHydrated()}>
			<div class="stack horizontal sm font-semi-bold" data-testid="match-timer">
				<time
					datetime={dateTime(props.time.currentMinutes)}
					class="text-lighter"
				>
					{displayValue(props.time.currentMinutes)}
				</time>
				<time datetime={dateTime(props.time.totalMinutes)}>
					{displayValue(props.time.totalMinutes)}
				</time>
			</div>
		</Show>
	);
}
