import type { RouteProps } from "@solidjs/router";
import { defineFileRoute } from "@solidjs/router/fs";
import { parse } from "date-fns";
import { createMemo, For } from "solid-js";
import { SendouSection } from "~/components/elements/Section";
import { Main } from "~/components/Main";
import { useDateTimeFormat } from "~/hooks/intl/useDateTimeFormat";
import { useMetaTags } from "~/hooks/useMetaTags";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { SendouRouteHandle } from "~/utils/route-handle";
import type { OrganizationStatsData } from "../api/organization-queries";
import * as queries from "../api/organization-queries";
import {
	ESTABLISHED_ORG,
	MONTH_PARAM_FORMAT,
} from "../tournament-organization-constants";
import styles from "./org.$slug_.stats.module.css";

export const route = defineFileRoute("/org/:slug/stats", {
	preload: ({ params }) => void queries.organizationStats(params.slug),
});

export const handle: SendouRouteHandle = {
	i18n: ["org"],
};

export default function OrganizationStatsPage(
	props: RouteProps<"/org/:slug/stats">,
) {
	const data = createMemo(() => queries.organizationStats(props.params.slug));

	useMetaTags(() => ({ title: "Organization stats" }));

	return (
		<Main class="stack lg">
			<EstablishedStatus data={data()} />
		</Main>
	);
}

function EstablishedStatus(props: { data: OrganizationStatsData }) {
	const { t } = useTranslation(["org"]);
	const { formatter } = useDateTimeFormat(
		{ month: "short", year: "numeric" },
		{ wallClock: true },
	);
	const meetsThreshold = () =>
		props.data.averageMonthlyParticipants >= ESTABLISHED_ORG.GAIN_THRESHOLD;

	const maxCount = () =>
		Math.max(
			ESTABLISHED_ORG.GAIN_THRESHOLD,
			...props.data.monthlyStats.map((monthStat) => monthStat.count),
		);

	return (
		<SendouSection title={t("org:stats.established.title")}>
			<div class="stack md">
				<div
					role="progressbar"
					aria-valuenow={props.data.averageMonthlyParticipants}
					aria-valuemin={0}
					aria-valuemax={ESTABLISHED_ORG.GAIN_THRESHOLD}
					aria-label={t("org:stats.established.title")}
					class={styles.progress}
				>
					<div class={styles.progressHeader}>
						<span class={styles.statNumber}>
							{props.data.averageMonthlyParticipants.toFixed(1)}
						</span>
						<span class="text-lighter">/ {ESTABLISHED_ORG.GAIN_THRESHOLD}</span>
					</div>
					<div class={styles.progressTrack}>
						<div
							class={[
								styles.progressBar,
								{ [styles.progressBarMet]: meetsThreshold() },
							]}
							style={{
								width: `${Math.min((props.data.averageMonthlyParticipants / ESTABLISHED_ORG.GAIN_THRESHOLD) * 100, 100)}%`,
							}}
						/>
					</div>
				</div>
				<div class="text-xs text-lighter">
					{t("org:stats.established.help", {
						months: ESTABLISHED_ORG.MONTHS_CONSIDERED,
						gain: ESTABLISHED_ORG.GAIN_THRESHOLD,
						lose: ESTABLISHED_ORG.LOSE_THRESHOLD,
					})}
				</div>
				<div class={styles.breakdown}>
					<For
						each={props.data.monthlyStats}
						keyed={(monthStat) => monthStat.month}
					>
						{(monthStat) => (
							<div
								role="progressbar"
								aria-valuenow={monthStat().count}
								aria-valuemin={0}
								aria-valuemax={maxCount()}
								aria-label={formatMonth(monthStat().month, formatter())}
								class={styles.breakdownRow}
							>
								<span class={styles.breakdownLabel}>
									{formatMonth(monthStat().month, formatter())}
								</span>
								<div class={styles.breakdownTrack}>
									<div
										class={styles.breakdownBar}
										style={{
											width: `${maxCount() > 0 ? Math.min((monthStat().count / maxCount()) * 100, 100) : 0}%`,
										}}
									/>
								</div>
								<span class={styles.breakdownCount}>{monthStat().count}</span>
							</div>
						)}
					</For>
				</div>
			</div>
		</SendouSection>
	);
}

function formatMonth(
	monthString: string,
	formatter: { format: (date: Date | number) => string | null },
) {
	const date = parse(monthString, MONTH_PARAM_FORMAT, new Date());
	return formatter.format(date) ?? undefined;
}
