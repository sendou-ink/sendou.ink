// twin-of: PlayableWindowsSummary.tsx@4253c80cf54b
import { For, Show } from "solid-js";
import { useDateTimeFormat } from "~/hooks/intl/useDateTimeFormat";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { PlayableWindowTier, TimeRange } from "../availability-types";
import styles from "./PlayableWindowsSummary.module.css";

type SummaryWindow = TimeRange & { tier: PlayableWindowTier };

/** The playable-window tier as a dot: filled for `FULL`, outlined for one short. */
export function TierDot(props: {
	full: boolean;
	class?: string;
	testId?: string;
}) {
	return (
		<span
			class={[
				styles.tierDot,
				props.class,
				{ [styles.tierDotFull]: props.full },
			]}
			data-testid={props.testId}
		/>
	);
}

/** The week's playable windows as one line per tier, shared by the schedule views. */
export function PlayableWindowsSummary(props: {
	windows: Array<SummaryWindow>;
	minPlayers: number;
}) {
	const { t } = useTranslation(["schedule"]);

	const fullWindows = () =>
		props.windows.filter((window) => window.tier === "FULL");
	const oneShortWindows = () =>
		props.windows.filter((window) => window.tier === "ONE_SHORT");

	return (
		<div class={styles.summary} data-testid="schedule-summary">
			<div class={styles.summaryRow}>
				<TierDot full />
				<span class={styles.summaryLabel}>
					{t("schedule:team.canPlay", { players: props.minPlayers })}
				</span>
				<WindowList windows={fullWindows()} />
			</div>
			{props.minPlayers > 1 && oneShortWindows().length > 0 ? (
				<div class={styles.summaryRow}>
					<TierDot full={false} />
					<span class={styles.summaryLabel}>
						{t("schedule:team.withSub", { players: props.minPlayers - 1 })}
					</span>
					<WindowList windows={oneShortWindows()} />
				</div>
			) : null}
		</div>
	);
}

function WindowList(props: { windows: Array<SummaryWindow> }) {
	const { t } = useTranslation(["schedule"]);
	const { formatter: windowFormatter } = useDateTimeFormat({
		weekday: "short",
		hour: "numeric",
		minute: "2-digit",
	});

	return (
		<Show
			when={props.windows.length > 0}
			fallback={
				<span class="text-lighter">{t("schedule:team.noWindows")}</span>
			}
		>
			<span class={styles.windowList}>
				<For each={props.windows} keyed={(window) => window.startsAt}>
					{(window) => (
						<span class={styles.window} data-testid="schedule-window">
							{windowFormatter().formatRange(
								window().startsAt,
								window().endsAt,
							)}
						</span>
					)}
				</For>
			</span>
		</Show>
	);
}
