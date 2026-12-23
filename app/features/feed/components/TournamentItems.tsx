import { Loading, lazy } from "solid-js";
import { Avatar } from "~/components/Avatar";
import { Badge } from "~/components/Badge";
import { Play } from "~/components/icons/lucide";
import { Placement } from "~/components/Placement";
import { TierPill } from "~/components/TierPill";
import {
	type TournamentStatus,
	tournamentLandingPage,
} from "~/features/tournament/tournament-urls";
import { tournamentOrganizationPage } from "~/features/tournament-organization/tournament-organization-urls";
import {
	CALENDAR_PAGE,
	tournamentSubsPage,
	trophyPage,
	userPage,
	youtubeThumbnailUrl,
} from "~/utils/urls";
import type { FeedItem } from "../core/FeedItems.server";
import type { FeedItemContent } from "./FeedItemCard";
import {
	countText,
	DateBlock,
	DayTime,
	durationText,
	LogoAvatar,
	NavIconAvatar,
	ordinalPlacement,
	TournamentRow,
	UserName,
	UserStack,
	WinLoss,
} from "./FeedParts";
import partsStyles from "./FeedParts.module.css";
import styles from "./TournamentItems.module.css";

// lazy so the WebGL renderer only loads once a trophy post shows up; a plain import thunk with `export`
// lets hydration preload the module the server rendered
const FeedTrophy = lazy(() => import("./FeedTrophy"), {
	export: "FeedTrophy",
});

const REGISTRATION_TEXTS = {
	OPEN: "Registration open",
	CLOSED: "Registration closed",
	INVITATIONAL: "Invite only",
} as const;

export function tournamentItemContent(
	item: FeedItem,
	/** The feed's "now", an accessor so a revalidation updates the text without rebuilding the post */
	now: () => number,
): FeedItemContent | null {
	switch (item.type) {
		case "TO_WIN": {
			const { data } = item;
			return {
				avatar: <Avatar user={data.actor} size="xs" />,
				line: (
					<>
						<UserName user={data.actor} /> won{" "}
						<TournamentLink tournament={data.tournament} />
						{data.seriesWin && data.seriesWin.count > 1 ? (
							<>
								, their{" "}
								<b>
									{ordinalPlacement(data.seriesWin.count)} {data.seriesWin.name}
								</b>{" "}
								win
							</>
						) : null}
					</>
				),
				body: (
					<div class={partsStyles.hero}>
						<div class={[partsStyles.rowNoWrap, partsStyles.between]}>
							<div class={partsStyles.rowNoWrap}>
								<Placement placement={1} size={44} textOnly={false} />
								<div class="text-xs text-lighter">
									of {countText(data.participantCount, "team")}
								</div>
							</div>
							<LogoAvatar
								url={data.tournament?.logoUrl ?? null}
								name={data.tournament?.name ?? ""}
								size="sm"
							/>
						</div>
						<div class={[partsStyles.row, partsStyles.between]}>
							<div>
								<div class="font-bold">{data.team.name}</div>
								<div class="text-xs text-lighter">
									{data.tournament?.organizationName
										? `${data.tournament.organizationName} · `
										: ""}
									seed {data.team.seed ?? "–"} · {data.setWins}–{data.setLosses}{" "}
									in sets
								</div>
							</div>
							<UserStack users={data.team.members} max={6} />
						</div>
						{data.path.length > 0 ? (
							<div class="stack xs">
								{data.path.map((match) => (
									<div class={[partsStyles.player, "text-xs"]}>
										<WinLoss isWin={match.isWin} />
										<span class={partsStyles.ellipsis}>
											vs {match.opponentName}
										</span>
										<span class="text-lighter">
											{match.score[0]}–{match.score[1]}
										</span>
									</div>
								))}
							</div>
						) : null}
					</div>
				),
			};
		}
		case "TO_PODIUM": {
			const { data } = item;
			return {
				avatar: <Avatar user={data.actor} size="xs" />,
				line: (
					<>
						<UserName user={data.actor} /> placed{" "}
						<b>{ordinalPlacement(data.placement)}</b> at{" "}
						<TournamentLink tournament={data.tournament} />
					</>
				),
				body: (
					<div class={[partsStyles.inset, partsStyles.rowNoWrap]}>
						<Placement placement={data.placement} size={36} />
						<div class={partsStyles.grow}>
							<div class={[partsStyles.ellipsis, "font-bold"]}>
								{data.team.name}
							</div>
							<div class="text-xs text-lighter">
								{ordinalPlacement(data.placement)} of {data.participantCount} ·{" "}
								{data.setWins}–{data.setLosses} in sets
								{data.knownOnTeam.length > 0
									? ` · with ${data.knownOnTeam.map((member) => member.username).join(", ")}`
									: ""}
							</div>
						</div>
						<span class={styles.podiumStack}>
							<UserStack users={data.team.members} max={4} />
						</span>
					</div>
				),
			};
		}
		case "TO_DIGEST": {
			const { data } = item;
			return {
				avatar: <LogoAvatar url={null} name="Weekend" />,
				line: (
					<>
						<b>{data.rows.length} friends</b> played {data.tournamentCount}{" "}
						tournaments in the last few days
					</>
				),
				body: (
					<div class={partsStyles.list}>
						{data.rows.map((row) => (
							<div class={partsStyles.digestRow}>
								<Avatar user={row.user} size="xxsm" />
								<div class={partsStyles.ellipsis}>
									<div class={[partsStyles.ellipsis, "text-xs"]}>
										<UserName user={row.user} /> · {row.teamName}
									</div>
									<a
										href={tournamentLandingPage({
											tournamentId: row.tournamentId,
											status: "FINISHED",
										})}
										class="text-xs text-lighter"
									>
										{row.tournamentName}
									</a>
								</div>
								<span
									class={[
										partsStyles.placing,
										{
											[styles.placingTop]: row.placement <= 3,
										},
									]}
								>
									{ordinalPlacement(row.placement)}
									<span class="text-xs text-lighter">
										/{row.participantCount}
									</span>
								</span>
							</div>
						))}
					</div>
				),
			};
		}
		case "TO_REGISTERED": {
			const { data } = item;
			return {
				avatar: <Avatar user={data.actor} size="xs" />,
				line: (
					<>
						<UserName user={data.actor} /> registered for{" "}
						<TournamentLink tournament={data.tournament} />
					</>
				),
				body: (
					<>
						<div class={partsStyles.inset}>
							<TournamentRow tournament={data.tournament} />
						</div>
						<div class={[partsStyles.row, partsStyles.between]}>
							<div class={partsStyles.rowNoWrap}>
								<UserStack users={data.team.members} />
								<b class="text-xs">{data.team.name}</b>
							</div>
							<span class="text-xs text-lighter">
								{countText(data.teamCount, "team")} registered
								{data.tournament?.startsAt
									? ` · in ${durationText(data.tournament.startsAt - now())}`
									: ""}
							</span>
						</div>
					</>
				),
			};
		}
		case "TO_UPSET": {
			const { data } = item;
			return {
				avatar: <Avatar user={data.actor} size="xs" />,
				line: (
					<>
						<UserName user={data.actor} />
						's team (seed {data.winnerSeed}) upset seed {data.loserSeed} at{" "}
						<TournamentLink tournament={data.tournament} />
					</>
				),
				body: (
					<div class={[partsStyles.inset, partsStyles.vs]}>
						<div class={partsStyles.vsSide}>
							<LogoAvatar
								url={data.winner.avatarUrl}
								name={data.winner.name}
								size="sm"
							/>
							<span class={partsStyles.ellipsis}>{data.winner.name}</span>
							<span class={partsStyles.pill}>Seed {data.winnerSeed}</span>
						</div>
						<div class={partsStyles.bigScore}>
							{data.score[0]}–{data.score[1]}
						</div>
						<div class={[partsStyles.vsSide, "text-lighter"]}>
							<LogoAvatar
								url={data.loser.avatarUrl}
								name={data.loser.name}
								size="sm"
							/>
							<span class={partsStyles.ellipsis}>{data.loser.name}</span>
							<span class={partsStyles.pill}>Seed {data.loserSeed}</span>
						</div>
					</div>
				),
			};
		}
		case "TO_LFG": {
			const { data } = item;
			return {
				avatar: <LogoAvatar url={data.team.avatarUrl} name={data.team.name} />,
				line: (
					<>
						<b>{data.team.name}</b> needs a player for{" "}
						<TournamentLink tournament={data.tournament} />
					</>
				),
				body: (
					<div class={partsStyles.inset}>
						{data.note ? (
							<div class={partsStyles.quote}>{data.note}</div>
						) : null}
						<div class={partsStyles.row}>
							<UserStack users={data.team.members} />
							{Array.from({ length: data.openSpots }, () => (
								<span class={styles.emptySlot} />
							))}
							{data.tournament?.startsAt ? (
								<span class="text-xs text-lighter whitespace-nowrap">
									<DayTime at={data.tournament.startsAt} />
								</span>
							) : null}
						</div>
					</div>
				),
				href: tournamentSubsPage(data.team.tournamentId),
			};
		}
		case "TO_ORG_NEW": {
			const { data } = item;
			return {
				avatar: (
					<LogoAvatar
						url={data.organization.avatarUrl}
						name={data.organization.name}
					/>
				),
				line: (
					<>
						<a
							href={tournamentOrganizationPage({
								organizationSlug: data.organization.slug,
							})}
							class="font-bold"
						>
							{data.organization.name}
						</a>{" "}
						announced <TournamentLink tournament={data.tournament} />
					</>
				),
				body: data.tournament?.startsAt ? (
					<div class={partsStyles.rowNoWrap}>
						<DateBlock at={data.tournament.startsAt} />
						<div class={["stack xs", partsStyles.grow]}>
							<span class="text-xs text-lighter">
								<DayTime at={data.tournament.startsAt} />
								{data.teamCount > 0
									? ` · ${countText(data.teamCount, "team")}`
									: null}
								{` · ${REGISTRATION_TEXTS[data.registration]}`}
							</span>
							<div class={styles.chain}>
								{data.bracketNames.map((name) => (
									<span>{name}</span>
								))}
							</div>
						</div>
					</div>
				) : null,
			};
		}
		case "TO_SERIES": {
			const { data } = item;
			return {
				avatar: (
					<LogoAvatar
						url={data.organization?.avatarUrl ?? null}
						name={data.organization?.name ?? data.seriesName}
					/>
				),
				line: (
					<>
						{data.organization ? (
							<a
								href={tournamentOrganizationPage({
									organizationSlug: data.organization.slug,
									seriesId: data.seriesId,
								})}
								class="font-bold"
							>
								{data.seriesName}
							</a>
						) : (
							<b>{data.seriesName}</b>
						)}{" "}
						standings, last 90 days
					</>
				),
				body: (
					<>
						<table class={partsStyles.table}>
							<thead>
								<tr>
									<th class={partsStyles.rankCell}>#</th>
									<th>Player</th>
									<th class={[partsStyles.numeric, styles.placementsCell]}>
										Placements
									</th>
									<th class={partsStyles.numeric}>Points</th>
								</tr>
							</thead>
							<tbody>
								{data.rows.map((row) => (
									<tr class={row.isViewer ? partsStyles.highlightRow : ""}>
										<td class={partsStyles.rankCell}>{row.placement}</td>
										<td class={partsStyles.fillCell}>
											<div class={partsStyles.rowNoWrap}>
												<Avatar
													user={row.user}
													size="xxxsm"
													class={styles.standingsAvatar}
												/>
												<a
													href={userPage(row.user)}
													class={partsStyles.ellipsis}
												>
													{row.user.username}
												</a>
											</div>
										</td>
										<td class={styles.placementsCell}>
											<MedalCounts placements={row.placements} />
										</td>
										<td class={partsStyles.numeric}>
											<b>{row.points}</b>
										</td>
									</tr>
								))}
							</tbody>
						</table>
					</>
				),
				href: data.organization
					? tournamentOrganizationPage({
							organizationSlug: data.organization.slug,
							seriesId: data.seriesId,
						})
					: undefined,
			};
		}
		case "TO_VOD": {
			const { data } = item;
			return {
				avatar: <Avatar user={data.actor} size="xs" />,
				line: (
					<>
						<UserName user={data.actor} /> added a VoD from{" "}
						<TournamentLink tournament={data.tournament} />
					</>
				),
				body: (
					<>
						<div class={partsStyles.thumb}>
							{data.platform === "YOUTUBE" ? (
								<img
									src={youtubeThumbnailUrl(data.platformVideoId, "mqdefault")}
									alt=""
									loading="lazy"
								/>
							) : null}
							<span class={partsStyles.thumbPlay}>
								<Play size={22} fill="currentColor" />
							</span>
							<span class={[partsStyles.thumbTag, partsStyles.pill]}>
								{data.platform === "TWITCH" ? "Twitch" : "YouTube"}
								{data.viewCount
									? ` · ${countText(data.viewCount, "view")}`
									: ""}
							</span>
						</div>
						<div
							class={[partsStyles.rowNoWrap, partsStyles.between, "text-xs"]}
						>
							<span class={partsStyles.ellipsis}>
								<b>{data.teams[0].name}</b> vs <b>{data.teams[1].name}</b>
							</span>
							<span class="text-lighter whitespace-nowrap">
								{data.score[0]}–{data.score[1]}
							</span>
						</div>
					</>
				),
			};
		}
		case "TO_BADGE": {
			const { data } = item;
			return {
				avatar: <Avatar user={data.actor} size="xs" />,
				line: (
					<>
						<UserName user={data.actor} /> earned the{" "}
						<b>{data.badge.displayName}</b> badge
					</>
				),
				body: (
					<div class={[partsStyles.inset, partsStyles.rowNoWrap]}>
						<Badge badge={data.badge} size={56} isAnimated={false} />
						<div>
							<div class="font-semi-bold">{data.badge.displayName}</div>
							<div class="text-xs text-lighter">
								From {data.tournament?.name} ·{" "}
								{data.ownerCount === 1
									? "1 player owns it"
									: `${data.ownerCount} players own it`}
							</div>
						</div>
					</div>
				),
			};
		}
		case "TO_TROPHY": {
			const { data } = item;
			return {
				avatar: <Avatar user={data.actor} size="xs" />,
				line: (
					<>
						<UserName user={data.actor} /> won a{" "}
						<a href={trophyPage(data.trophy.id)} class="font-bold">
							{data.trophy.name}
						</a>{" "}
						trophy
					</>
				),
				body: (
					<div class={[partsStyles.hero, partsStyles.heroRow]}>
						<Loading fallback={<div class={styles.trophySlot} />}>
							<FeedTrophy trophy={data.trophy} tier={data.tier} />
						</Loading>
						<div class={partsStyles.grow}>
							<div class="font-bold">{data.trophy.name}</div>
							<div class="text-xs text-lighter">{data.tournament?.name}</div>
						</div>
					</div>
				),
			};
		}
		case "TROPHY_NEW": {
			const { data } = item;
			return {
				avatar: <Avatar user={data.actor} size="xs" />,
				line: (
					<>
						<UserName user={data.actor} /> made the{" "}
						<a href={trophyPage(data.trophy.id)} class="font-bold">
							{data.trophy.name}
						</a>{" "}
						trophy
					</>
				),
				body: (
					<div class={[partsStyles.hero, partsStyles.heroRow]}>
						<Loading fallback={<div class={styles.trophySlot} />}>
							<FeedTrophy trophy={data.trophy} tier={null} />
						</Loading>
						<div class={partsStyles.grow}>
							<div class="font-bold">{data.trophy.name}</div>
							{data.organizationName ? (
								<div class="text-xs text-lighter">{data.organizationName}</div>
							) : null}
						</div>
					</div>
				),
			};
		}
		case "CALENDAR_FRIENDS_SAVED": {
			const { data } = item;
			return {
				avatar: <UserStack users={data.users} max={3} />,
				line: (
					<>
						<b>
							{data.users.length}{" "}
							{data.users.length === 1 ? "friend" : "friends"}
						</b>{" "}
						saved <TournamentLink tournament={data.tournament} />
					</>
				),
				body: (
					<>
						<div class={partsStyles.inset}>
							<TournamentRow tournament={data.tournament} />
						</div>
						<div class={partsStyles.row}>
							{data.users.map((user) => (
								<span class={partsStyles.rowNoWrap}>
									<Avatar user={user} size="xxs" />
									<UserName user={user} />
								</span>
							))}
						</div>
					</>
				),
			};
		}
		case "TO_LUTI_REGISTRATION": {
			const { data } = item;
			return {
				avatar: <NavIconAvatar navIcon="luti" />,
				line: <b>Registration is open for LUTI Season {data.season}</b>,
				body: (
					<div class="text-sm">
						Leagues Under The Ink is back. Sign your team up before the
						deadline.
					</div>
				),
				href: data.href,
			};
		}
		case "TO_SHOWCASE": {
			const { data } = item;
			return {
				avatar: <NavIconAvatar navIcon="calendar" />,
				line: (
					<>
						<b>
							{data.kind === "WEEKEND"
								? "Tournaments this weekend"
								: "Tournaments this week"}
						</b>
					</>
				),
				body: (
					<>
						<div class={[partsStyles.list, styles.showcaseList]}>
							{data.tournaments.map((tournament) => (
								<div class={[partsStyles.digestRow, styles.showcaseRow]}>
									<LogoAvatar
										url={tournament.logoUrl}
										name={tournament.name}
										size="xs"
									/>
									<div class={partsStyles.ellipsis}>
										<div class={partsStyles.ellipsis}>
											<a href={tournament.url} class="font-bold">
												{tournament.name}
											</a>
										</div>
										<div class={[partsStyles.ellipsis, "text-xs text-lighter"]}>
											<DayTime at={tournament.startsAt} />
											{tournament.organization
												? ` · ${tournament.organization.name}`
												: ""}
										</div>
									</div>
									<div class={styles.showcaseEnd}>
										<span class={styles.showcaseTier}>
											{tournament.tier !== null ||
											tournament.tentativeTier !== null ? (
												<TierPill
													tier={(tournament.tier ?? tournament.tentativeTier)!}
													isTentative={tournament.tier === null}
													withoutAnimation
												/>
											) : null}
										</span>
										<span class="text-xs text-lighter">
											{countText(tournament.teamsCount, "team")}
										</span>
									</div>
								</div>
							))}
						</div>
					</>
				),
				href: CALENDAR_PAGE,
			};
		}
		case "TO_RESULT_FEATURED": {
			const { data } = item;
			const winner = data.podium[0]?.team;
			return {
				avatar: (
					<LogoAvatar
						url={data.tournament?.logoUrl ?? null}
						name={data.tournament?.name ?? ""}
					/>
				),
				line: (
					<>
						{winner ? <b>{winner.name}</b> : "A team"} won{" "}
						<TournamentLink tournament={data.tournament} />
					</>
				),
				body: <PodiumBody data={data} />,
			};
		}
		case "ON_THIS_DAY": {
			const { data } = item;
			const winner = data.podium[0]?.team;
			return {
				avatar: <LogoAvatar url={null} name="On this day" />,
				line: (
					<>
						<b>
							{data.yearsAgo} {data.yearsAgo === 1 ? "year" : "years"} ago today
						</b>{" "}
						{winner ? <b>{winner.name}</b> : "a team"} won{" "}
						<TournamentLink tournament={data.tournament} />
					</>
				),
				body: <PodiumBody data={data} />,
			};
		}
		case "TO_BRACKET_PREVIEW": {
			const { data } = item;
			return {
				avatar: (
					<LogoAvatar
						url={data.tournament?.logoUrl ?? null}
						name={data.tournament?.name ?? ""}
					/>
				),
				line: (
					<>
						Registration closed for{" "}
						<TournamentLink tournament={data.tournament} /> with{" "}
						<b>{countText(data.teamCount, "team")}</b>
					</>
				),
				body: (
					<>
						<table class={partsStyles.table}>
							<tbody>
								{data.teams.flatMap((row, index) => {
									const previous = data.teams[index - 1];
									const isGap =
										previous && row.projectedSeed > previous.projectedSeed + 1;

									return [
										isGap ? (
											<tr>
												<td colspan={3} class="text-lighter">
													…
												</td>
											</tr>
										) : null,
										<tr
											class={
												row.isOwn || row.known.length > 0
													? partsStyles.highlightRow
													: ""
											}
										>
											<td class={partsStyles.rankCell}>#{row.projectedSeed}</td>
											<td class={partsStyles.fillCell}>
												<div class={partsStyles.rowNoWrap}>
													<UserStack users={row.team.members} max={4} />
													<span class={partsStyles.ellipsis}>
														{row.team.name}
													</span>
													{row.isOwn ? (
														<span class={partsStyles.pill}>You</span>
													) : row.known.length > 0 ? (
														<span
															class={[partsStyles.pill, partsStyles.ellipsis]}
														>
															{row.known
																.map((member) => member.username)
																.join(", ")}
														</span>
													) : null}
												</div>
											</td>
											<td class={partsStyles.numeric}>
												{row.sp ? `${row.sp} SP` : "–"}
											</td>
										</tr>,
									];
								})}
							</tbody>
						</table>
						<div class="text-xs text-lighter">
							Projected from the members' SendouQ power, seeding can change
							until the start
							{data.tournament?.startsAt ? (
								<>
									{" "}
									· starts <DayTime at={data.tournament.startsAt} />
								</>
							) : null}
						</div>
					</>
				),
			};
		}
		case "TO_STAFF": {
			const { data } = item;
			return {
				avatar: <Avatar user={data.actor} size="xs" />,
				line: (
					<>
						<UserName user={data.actor} /> is{" "}
						{data.role === "ORGANIZER" ? "organizing" : "streaming"}{" "}
						<TournamentLink tournament={data.tournament} />
					</>
				),
				body: (
					<div class={partsStyles.inset}>
						<TournamentRow tournament={data.tournament} />
					</div>
				),
			};
		}
		default:
			return null;
	}
}

function PodiumBody(props: {
	data: Extract<FeedItem, { type: "TO_RESULT_FEATURED" }>["data"];
}) {
	return (
		<div class={partsStyles.hero}>
			<div class={[partsStyles.rowNoWrap, partsStyles.between]}>
				<TournamentRow tournament={props.data.tournament} />
				{props.data.tier !== null ? (
					<TierPill tier={props.data.tier} withoutAnimation />
				) : null}
			</div>
			<div class={partsStyles.list}>
				{props.data.podium.map(({ placement, team }) => (
					<div class={partsStyles.digestRow}>
						<Placement placement={placement} size={28} />
						<div class={partsStyles.ellipsis}>
							<div class={[partsStyles.ellipsis, "font-semi-bold"]}>
								{team.name}
							</div>
							<div class={[partsStyles.ellipsis, "text-xs text-lighter"]}>
								{team.members.map((member) => member.username).join(", ")}
							</div>
						</div>
						<span class={styles.podiumStack}>
							<UserStack users={team.members} max={4} />
						</span>
					</div>
				))}
			</div>
			<div class="text-xs text-lighter">
				{countText(props.data.teamCount, "team")}
			</div>
		</div>
	);
}

function MedalCounts(props: {
	placements: { first: number; second: number; third: number };
}) {
	return (
		<div class={styles.medalCounts}>
			{[
				props.placements.first,
				props.placements.second,
				props.placements.third,
			].map((count, i) => (
				<span class={styles.medalCount}>
					<Placement placement={i + 1} size={16} />
					<span class={styles.medalTimes}>×</span>
					{count}
				</span>
			))}
		</div>
	);
}

function TournamentLink(props: {
	tournament?: {
		tournamentId: number | null;
		tournamentStatus: TournamentStatus | null;
		name: string;
	};
}) {
	return (
		<>
			{props.tournament?.tournamentId ? (
				<a
					href={tournamentLandingPage({
						tournamentId: props.tournament.tournamentId,
						status: props.tournament.tournamentStatus,
					})}
					class="font-bold"
				>
					{props.tournament.name}
				</a>
			) : null}
		</>
	);
}
