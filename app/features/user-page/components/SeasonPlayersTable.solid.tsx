// twin-of: SeasonPlayersTable.tsx@00bb15afa3fb
import { For, Show } from "solid-js";
import { Avatar } from "~/components/Avatar";
import { LineChart } from "~/components/LineChart";
import { userSeasonsPage } from "~/features/user-page/user-page-urls";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { winPercentage } from "~/utils/number";
import * as SeasonPlayerActivity from "../core/SeasonPlayerActivity";
import type { UserSeasonsStatsLoaderData } from "../loaders/u.$identifier.seasons.stats.server";
import styles from "./SeasonPlayersTable.module.css";

type SeasonPlayer = NonNullable<
	UserSeasonsStatsLoaderData["overview"]
>["mates"][number] & {
	setsPerWeek?: NonNullable<
		UserSeasonsStatsLoaderData["players"]
	>["list"][number]["setsPerWeek"];
};

/**
 * Teammates or opponents of a season, a row per player linking to their season.
 * "compact" shows only the set record, "full" also the map record, win rate and sets played per week.
 */
export function SeasonPlayersTable(props: {
	players: SeasonPlayer[];
	/** Only shown by the "full" variant, with each player's `setsPerWeek` */
	activityWeeks?: number[];
	season: number;
	variant: "compact" | "full";
}) {
	const { t } = useTranslation(["user"]);

	const activityWeeks = () => props.activityWeeks ?? [];
	const showActivity = () =>
		props.variant === "full" && activityWeeks().length >= 2;

	return (
		<Show
			when={props.players.length > 0}
			fallback={
				<div class="text-sm text-lighter text-center italic my-4">
					{t("user:seasons.stats.notEnoughData")}
				</div>
			}
		>
			<div
				class={styles.table}
				data-variant={props.variant}
				data-activity={String(showActivity())}
			>
				{props.variant === "full" ? (
					<div class={styles.header}>
						<span>{t("user:seasons.stats.players.player")}</span>
						<span class={styles.numeric}>{t("user:seasons.summary.sets")}</span>
						<span class={[styles.numeric, styles.wideOnly]}>
							{t("user:seasons.summary.maps")}
						</span>
						<span class={[styles.numeric, styles.wideOnly]}>
							{t("user:seasons.stats.players.winRate")}
						</span>
						{showActivity() ? (
							<span class={styles.activity}>
								{t("user:seasons.stats.players.activity")}
							</span>
						) : null}
					</div>
				) : null}
				<For each={props.players} keyed={(player) => player.user.id}>
					{(player) => {
						const setWinRate = () =>
							winPercentage(player().setWins, player().setLosses);

						return (
							<a
								href={userSeasonsPage({
									user: player().user,
									season: props.season,
								})}
								class={styles.row}
							>
								<span class={styles.player}>
									<Avatar user={player().user} size="xxsm" />
									<span class="truncate">{player().user.username}</span>
								</span>
								<span class={[styles.numeric, "font-semi-bold"]}>
									{player().setWins}–{player().setLosses}
								</span>
								{props.variant === "full" ? (
									<>
										<span class={[styles.numeric, styles.wideOnly]}>
											{player().mapWins}–{player().mapLosses}
										</span>
										<span class={[styles.numeric, styles.wideOnly]}>
											{typeof setWinRate() === "number"
												? `${Math.round(setWinRate()!)}%`
												: "–"}
										</span>
									</>
								) : null}
								{showActivity() ? (
									<LineChart
										series={[
											{
												label: t("user:seasons.summary.sets"),
												points: SeasonPlayerActivity.weeklyPoints({
													weeks: activityWeeks(),
													setsPerWeek: player().setsPerWeek ?? [],
												}),
											},
										]}
										xAxis={{ type: "date" }}
										area
										sparkline
										class={`${styles.activity} ${styles.sparkline}`}
										ariaLabel={t("user:seasons.stats.players.activity")}
									/>
								) : null}
							</a>
						);
					}}
				</For>
			</div>
		</Show>
	);
}
