// twin-of: PlayItems.tsx@d553cb9a269c
import { Show } from "solid-js";
import { Avatar } from "~/components/Avatar";
import { LinkButton } from "~/components/elements/Button";
import {
	Image,
	ModeImage,
	StageImage,
	TierImage,
	WeaponImage,
} from "~/components/Image";
import { LocaleTime } from "~/components/LocaleTime";
import { LocaleTimeRange } from "~/components/LocaleTimeRange";
import { leaderboardsPage } from "~/features/leaderboards/leaderboards-urls";
import { settingsSearchParams } from "~/features/settings/settings-search-params";
import type { ModeShort, StageId } from "~/modules/in-game-lists/types";
import {
	lobbyPage,
	SENDOUQ_PAGE,
	SETTINGS_PAGE,
	sendouQMatchPage,
	sqHeaderGuyImageUrl,
	teamPage,
	userPage,
} from "~/utils/urls";
import type { FeedItem } from "../core/FeedItems.server";
import type { FeedItemContent } from "./FeedItemCard";
import {
	countText,
	DayTime,
	LogoAvatar,
	MapTiles,
	NavIconAvatar,
	StageName,
	tierLabel,
	UnknownWeaponImage,
	UserName,
	UserStack,
	WeaponName,
	WeaponSlot,
	WinLoss,
} from "./FeedParts";
import partsStyles from "./FeedParts.module.css";
import styles from "./PlayItems.module.css";

export function playItemContent(item: FeedItem): FeedItemContent | null {
	switch (item.type) {
		case "SQ_SET": {
			const { data } = item;
			return {
				avatar: <Avatar user={data.actor} size="xs" />,
				line: data.promotion ? (
					<>
						<UserName user={data.actor} /> ranked up to{" "}
						<b>{tierLabel(data.promotion.to)}</b> after a{" "}
						<a href={sendouQMatchPage(data.matchId)}>SendouQ set</a> win
					</>
				) : (
					<>
						<UserName user={data.actor} />
						's team beat a{" "}
						<b>{data.opponentTier ? tierLabel(data.opponentTier) : ""}</b> team
						in a <a href={sendouQMatchPage(data.matchId)}>SendouQ set</a>
					</>
				),
				body: (
					<>
						{data.promotion ? (
							<div class={[partsStyles.hero, partsStyles.heroAccent]}>
								<div class={partsStyles.rowNoWrap}>
									<TierImage tier={data.promotion.from} width={56} />
									<span class="text-lighter">→</span>
									<TierImage tier={data.promotion.to} width={56} />
									<div class={["ml-auto", styles.alignEnd]}>
										<div class="font-bold">
											<span class={styles.promotionFrom}>
												{tierLabel(data.promotion.from)} →{" "}
											</span>
											{tierLabel(data.promotion.to)}
										</div>
										{data.newSp !== null ? (
											<div class="text-xs text-lighter">
												{`${data.newSp}\u00a0SP`}
											</div>
										) : null}
									</div>
								</div>
								<div class={styles.heroResult}>
									<span class={styles.verdict}>
										{data.isWin ? "Victory" : "Defeat"}
									</span>
									<span class={styles.heroScore}>
										{data.score[0]}–{data.score[1]}
									</span>
									{data.spDiff !== null ? (
										<span
											class={[
												"ml-auto",
												data.spDiff >= 0 ? styles.plusDelta : styles.minusDelta,
											]}
										>
											{data.spDiff > 0 ? "+" : ""}
											{data.spDiff} SP
										</span>
									) : null}
								</div>
							</div>
						) : (
							<>
								<span class={[partsStyles.pill, partsStyles.upsetPill]}>
									Upset
								</span>
								<div
									class={[
										styles.resultBand,
										data.isWin ? styles.resultBandWin : styles.resultBandLoss,
									]}
								>
									<span class={styles.verdict}>
										{data.isWin ? "Victory" : "Defeat"}
									</span>
									<span class={partsStyles.bigScore}>
										{data.score[0]}–{data.score[1]}
									</span>
									<span class="ml-auto" />
									{data.tier ? <TierImage tier={data.tier} width={36} /> : null}
									{data.spDiff !== null ? (
										<span class={styles.alignEnd}>
											<span
												class={
													data.spDiff >= 0
														? styles.plusDelta
														: styles.minusDelta
												}
											>
												{data.spDiff > 0 ? "+" : ""}
												{data.spDiff}
											</span>
											<br />
											<span class="text-xs text-lighter">
												{`${data.newSp}\u00a0SP`}
											</span>
										</span>
									) : null}
								</div>
							</>
						)}
						<MapTiles maps={data.maps} max={7} />
						<div class={styles.columns}>
							{[
								{ label: "Team", players: data.team },
								{ label: "Opponents", players: data.opponents },
							].map((side) => (
								<div class={styles.column}>
									<span class={styles.label}>{side.label}</span>
									{side.players.map((player) => (
										<div class={partsStyles.player}>
											<Avatar user={player.user} size="xxs" />
											<span class={partsStyles.ellipsis}>
												{player.user.username}
											</span>
											<WeaponSlot weaponSplId={player.weaponSplId} />
										</div>
									))}
								</div>
							))}
						</div>
					</>
				),
			};
		}
		case "SQ_STREAK": {
			const { data } = item;
			return {
				avatar: <Avatar user={data.actor} size="xs" />,
				line: (
					<>
						<UserName user={data.actor} /> is on a <b>{data.streak}-set</b> win
						streak
					</>
				),
				body: (
					<div class={partsStyles.rowNoWrap}>
						<span class={[partsStyles.bigScore, "text-success"]}>
							{data.streak}
						</span>
						<div class="stack sm">
							<div class={partsStyles.row}>
								{Array.from({ length: data.streak }, () => (
									<WinLoss isWin />
								))}
							</div>
							{data.tier ? (
								<span class="text-xs text-lighter">
									{tierLabel(data.tier)} · {`${data.sp}\u00a0SP`}
								</span>
							) : null}
						</div>
						{data.tier ? (
							<span class="ml-auto">
								<TierImage tier={data.tier} width={56} />
							</span>
						) : null}
					</div>
				),
			};
		}
		case "SQ_LEADERBOARD": {
			const { data } = item;
			return {
				avatar: <Avatar user={data.actor} size="xs" />,
				line: (
					<>
						<UserName user={data.actor} /> is <b>#{data.placement}</b> on the
						season leaderboard
					</>
				),
				body: (
					<>
						<table class={partsStyles.table}>
							<tbody>
								{data.neighbors.map((neighbor) => (
									<tr
										class={
											neighbor.user.id === data.actor.id
												? partsStyles.highlightRow
												: ""
										}
									>
										<td class={partsStyles.rankCell}>#{neighbor.placement}</td>
										<td class={partsStyles.fillCell}>
											<div class={partsStyles.rowNoWrap}>
												<Avatar user={neighbor.user} size="xxxsm" />
												<a
													href={userPage(neighbor.user)}
													class={partsStyles.ellipsis}
												>
													{neighbor.user.username}
												</a>
											</div>
										</td>
										<td class={partsStyles.numeric}>{neighbor.sp} SP</td>
									</tr>
								))}
							</tbody>
						</table>
						<div class="text-xs text-lighter">
							Top {Math.max(1, Math.round((data.placement / data.total) * 100))}
							% of {data.total} ranked players
							{data.tier ? ` · ${tierLabel(data.tier)}` : ""}
						</div>
					</>
				),
			};
		}
		case "SQ_MILESTONE": {
			const { data } = item;
			return {
				avatar: <Avatar user={data.actor} size="xs" />,
				line: (
					<>
						<UserName user={data.actor} /> played their{" "}
						<b>{data.milestone}th</b> SendouQ set
					</>
				),
				body: (
					<div class={partsStyles.rowNoWrap}>
						<span class={partsStyles.bigScore}>{data.milestone}</span>
						<span class="text-xs text-lighter">
							sets since{" "}
							<LocaleTime
								inline
								date={data.since}
								options={{ month: "long", year: "numeric" }}
							/>
						</span>
					</div>
				),
			};
		}
		case "SQ_SEASON_RECAP": {
			const { data } = item;
			return {
				avatar: <Avatar user={data.actor} size="xs" />,
				line: (
					<>
						<UserName user={data.actor} />
						's Season {data.season} recap
					</>
				),
				body: (
					<>
						<div class={styles.stats}>
							<div class={styles.stat}>
								<span class={styles.label}>Final rank</span>
								<span class={styles.statValue}>#{data.placement}</span>
								<span class="text-xs text-lighter">of {data.total}</span>
							</div>
							<div class={styles.stat}>
								<span class={styles.label}>Tier</span>
								<span class={styles.statValue}>
									{data.tier ? (
										<>
											<TierImage tier={data.tier} width={28} />
											{tierLabel(data.tier)}
										</>
									) : (
										"–"
									)}
								</span>
								<span class="text-xs text-lighter">{`${data.sp}\u00a0SP`}</span>
							</div>
							<div class={styles.stat}>
								<span class={styles.label}>Maps</span>
								<span class={styles.statValue}>
									{data.mapWins}–{data.mapLosses}
								</span>
								<span class="text-xs text-lighter">
									{Math.round(
										(data.mapWins /
											Math.max(1, data.mapWins + data.mapLosses)) *
											100,
									)}
									% won
								</span>
							</div>
							<div class={styles.stat}>
								<span class={styles.label}>Top weapon</span>
								<span class={styles.statValue}>
									{data.weaponSplId !== null ? (
										<WeaponImage
											weaponSplId={data.weaponSplId}
											variant="build"
											size={28}
										/>
									) : (
										<UnknownWeaponImage size={28} />
									)}
								</span>
								<span class={[partsStyles.ellipsis, "text-xs text-lighter"]}>
									{data.weaponSplId !== null ? (
										<WeaponName weaponSplId={data.weaponSplId} />
									) : (
										"None reported"
									)}
								</span>
							</div>
							<MapStat label="Best map" map={data.bestMap} />
							<MapStat label="Worst map" map={data.worstMap} />
						</div>
					</>
				),
			};
		}
		case "SQ_RIVALRY": {
			const { data } = item;
			return {
				avatar: <Avatar user={data.actor} size="xs" />,
				line: (
					<>
						<UserName user={data.actor} /> keeps running into{" "}
						<UserName user={data.other} />
					</>
				),
				body: (
					<div class={[partsStyles.inset, partsStyles.vs]}>
						<div class={partsStyles.vsSide}>
							<Avatar user={data.actor} size="sm" />
							<span class={partsStyles.ellipsis}>{data.actor.username}</span>
						</div>
						<div>
							<div class={partsStyles.bigScore}>
								{data.sets[0]}–{data.sets[1]}
							</div>
							<div class="text-xs text-lighter">sets this season</div>
							<div class="text-xs text-lighter">
								{data.maps[0]}–{data.maps[1]} maps
							</div>
						</div>
						<div class={partsStyles.vsSide}>
							<Avatar user={data.other} size="sm" />
							<span class={partsStyles.ellipsis}>{data.other.username}</span>
						</div>
					</div>
				),
			};
		}
		case "SQ_SEASON_START": {
			const { data } = item;
			return {
				avatar: <NavIconAvatar navIcon="sendouq" />,
				line: data.isCountdown ? (
					<>
						<b>SendouQ Season {data.nth}</b> starts{" "}
						<DayTime at={data.startsAt} />
					</>
				) : (
					<>
						<b>SendouQ Season {data.nth}</b> has started
					</>
				),
				body: (
					<div class={[partsStyles.hero, partsStyles.heroAccent]}>
						<div class={partsStyles.rowNoWrap}>
							<div class={partsStyles.grow}>
								<div class={partsStyles.bigScore}>Season {data.nth}</div>
								<div class="text-xs text-lighter">
									<LocaleTimeRange
										from={data.startsAt}
										to={data.endsAt}
										options={{ month: "short", day: "numeric" }}
										inline
									/>
								</div>
							</div>
							<Image
								path={sqHeaderGuyImageUrl(data.nth)}
								alt=""
								height={110}
								containerClassName={partsStyles.noShrink}
							/>
						</div>
						{data.isCountdown ? (
							<LinkButton
								to={settingsSearchParams.href(SETTINGS_PAGE, {
									tab: "match-profile",
								})}
								size="small"
							>
								Set up your match profile
							</LinkButton>
						) : (
							<LinkButton to={SENDOUQ_PAGE} size="small">
								Join the queue
							</LinkButton>
						)}
					</div>
				),
			};
		}
		case "SQ_SEASON_ENDING": {
			const { data } = item;
			const { goal, rank } = data;
			return {
				avatar: <NavIconAvatar navIcon="sendouq" />,
				line: (
					<>
						<b>SendouQ Season {data.nth}</b> ends <DayTime at={data.endsAt} />
					</>
				),
				body: (
					<div class={[partsStyles.inset, partsStyles.rowNoWrap]}>
						{rank ? <TierImage tier={rank.tier} width={40} /> : null}
						<div class={partsStyles.grow}>
							<div class="font-semi-bold">
								{rank
									? `${tierLabel(rank.tier)} · ${rank.sp}\u00a0SP`
									: `${data.setCount} ${data.setCount === 1 ? "set" : "sets"} played`}
							</div>
							{rank ? (
								<div class="text-xs text-lighter">
									{rank.placement ? `#${rank.placement} · ` : null}
									{countText(data.setCount, "set")} played
								</div>
							) : null}
							{goal ? (
								<div class="text-sm">
									{goal.type === "GET_RANKED" ? (
										<>
											<b>
												{goal.setsShort} more{" "}
												{goal.setsShort === 1 ? "set" : "sets"}
											</b>{" "}
											to get ranked
										</>
									) : (
										<>
											<b>{goal.spShort} SP</b> away from{" "}
											<b>{tierLabel(goal.tier)}</b>
										</>
									)}
								</div>
							) : null}
						</div>
					</div>
				),
				href: SENDOUQ_PAGE,
			};
		}
		case "LEADERBOARD_TOP": {
			const { data } = item;
			return {
				avatar: <NavIconAvatar navIcon="leaderboards" />,
				line: (
					<>
						<b>Top of the SendouQ leaderboard</b> this week
					</>
				),
				body: (
					<>
						<div class={[styles.columns, styles.columnsStackNarrow]}>
							<div class={styles.column}>
								<span class={styles.label}>Players</span>
								{data.players.map((player) => (
									<div class={partsStyles.player}>
										<Avatar user={player.user} size="xxs" />
										<span class={partsStyles.ellipsis}>
											<a href={userPage(player.user)}>{player.user.username}</a>
											<PlacementMovement
												placement={player.placement}
												previousPlacement={player.previousPlacement}
											/>
										</span>
										<span class={[styles.alignEnd, "whitespace-nowrap"]}>
											{player.sp.toFixed(1)}
											{player.weeklyChange ? (
												<span
													class={[
														"text-xs",
														player.weeklyChange > 0
															? styles.plusDelta
															: styles.minusDelta,
													]}
												>
													{" "}
													{player.weeklyChange > 0 ? "+" : ""}
													{player.weeklyChange}
												</span>
											) : null}
										</span>
									</div>
								))}
							</div>
							<div class={styles.column}>
								<span class={styles.label}>Teams</span>
								{data.teams.map((entry) => (
									<div class={partsStyles.player}>
										<UserStack users={entry.members} />
										{entry.team ? (
											<a
												href={teamPage(entry.team.customUrl)}
												class={partsStyles.ellipsis}
											>
												{entry.team.name}
											</a>
										) : (
											<span class={partsStyles.ellipsis}>
												{entry.members
													.map((member) => member.username)
													.join(", ")}
											</span>
										)}
										<span class={styles.alignEnd}>{entry.sp.toFixed(1)}</span>
									</div>
								))}
							</div>
						</div>
						<a
							href={leaderboardsPage({ season: data.season })}
							class="text-xs font-semi-bold"
						>
							Full leaderboard
						</a>
					</>
				),
			};
		}
		case "SQ_META": {
			const { data } = item;
			return {
				avatar: <NavIconAvatar navIcon="sendouq" />,
				line: (
					<>
						<b>Weapon trends</b> in SendouQ this week
					</>
				),
				body: (
					<>
						<div class={styles.columns}>
							{[
								{ label: "Rising", rows: data.rising },
								{ label: "Falling", rows: data.falling },
							].map((column) => (
								<div class={styles.column}>
									<span class={styles.label}>{column.label}</span>
									{column.rows.map((row) => (
										<div class={partsStyles.rowNoWrap}>
											<WeaponImage
												weaponSplId={row.weaponSplId}
												variant="build"
												size={26}
											/>
											<span class="text-xs">{row.sharePercentage}%</span>
											<span
												class={[
													"ml-auto text-xs",
													row.changePercentage === null ||
													row.changePercentage > 0
														? styles.plusDelta
														: styles.minusDelta,
												]}
											>
												{row.changePercentage === null
													? "New"
													: `${row.changePercentage > 0 ? "+" : ""}${row.changePercentage}%`}
											</span>
										</div>
									))}
								</div>
							))}
						</div>
						<div class="text-xs text-lighter">
							Change in share of play vs last week, weighted towards higher
							ranked players · {data.playerCount} players
						</div>
					</>
				),
			};
		}
		case "LOBBY_RECAP": {
			const { data } = item;
			return {
				avatar: <LogoAvatar url={null} name={data.name} />,
				line: (
					<>
						<a href={lobbyPage(data.lobbyId)} class="font-bold">
							{data.name}
						</a>{" "}
						wrapped up · {countText(data.setCount, "set")},{" "}
						{countText(data.playerCount, "player")}
					</>
				),
				body: (
					<table class={partsStyles.table}>
						<tbody>
							{data.top.map((player) => (
								<tr>
									<td class={partsStyles.rankCell}>#{player.placement}</td>
									<td class={partsStyles.fillCell}>
										<div class={partsStyles.rowNoWrap}>
											<Avatar user={player} size="xxxsm" />
											<span class={partsStyles.ellipsis}>
												<UserName user={player} />
											</span>
										</div>
									</td>
									<td class={partsStyles.numeric}>
										{player.setWins}–{player.setLosses}
									</td>
								</tr>
							))}
						</tbody>
					</table>
				),
			};
		}
		default:
			return null;
	}
}

function MapStat(props: {
	label: string;
	map: {
		mode: ModeShort;
		stageId: StageId;
		wins: number;
		losses: number;
	} | null;
}) {
	return (
		<div class={[styles.stat, styles.statMap]}>
			{props.map ? (
				<StageImage
					stageId={props.map.stageId}
					width={240}
					class={styles.statMapImage}
					containerClassName={styles.statMapImageContainer}
				/>
			) : null}
			<span class={styles.label}>{props.label}</span>
			<span class={styles.statValue}>
				{props.map ? `${props.map.wins}–${props.map.losses}` : "–"}
			</span>
			<span class={[partsStyles.rowNoWrap, "text-xs"]}>
				<Show when={props.map} fallback="Not enough games">
					{(map) => (
						<>
							<ModeImage mode={map().mode} size={16} />
							<span class={partsStyles.ellipsis}>
								<StageName stageId={map().stageId} />
							</span>
						</>
					)}
				</Show>
			</span>
		</div>
	);
}

function PlacementMovement(props: {
	placement: number;
	previousPlacement: number | null;
}) {
	const isUp = () =>
		props.previousPlacement !== null &&
		props.previousPlacement > props.placement;

	return (
		<>
			{props.previousPlacement === null ? (
				<span class={[styles.plusDelta, "text-xs"]}> new</span>
			) : props.previousPlacement === props.placement ? null : (
				<span
					class={[isUp() ? styles.plusDelta : styles.minusDelta, "text-xs"]}
				>
					{" "}
					{isUp() ? "▲" : "▼"}
					{Math.abs(props.previousPlacement - props.placement)}
				</span>
			)}
		</>
	);
}
