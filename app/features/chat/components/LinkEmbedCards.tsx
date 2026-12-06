import clsx from "clsx";
import {
	ArrowUpRight,
	BookOpen,
	Calculator,
	IdCard,
	Network,
	Play,
	Swords,
	Trophy,
	Users,
} from "lucide-react";
import * as React from "react";
import { useTranslation } from "react-i18next";
import { Link, useFetcher } from "react-router";
import { Avatar } from "~/components/Avatar";
import { Badge } from "~/components/Badge";
import { ModeImage, TierImage, WeaponImage } from "~/components/Image";
import { LocaleTime } from "~/components/LocaleTime";
import { Placement } from "~/components/Placement";
import { Config } from "~/config";
import { tournamentBracketsPage } from "~/features/tournament-bracket/tournament-bracket-urls";
import { UserCard } from "~/features/user-card/components/UserCard";
import type { CommonUser } from "~/utils/kysely.server";
import {
	abilityImageUrl,
	articlePreviewUrl,
	calendarEventPage,
	mainWeaponImageUrl,
	type NavIcon as NavIconName,
	navIconUrl,
	tournamentPage,
	tournamentTeamsPage,
	youtubeThumbnailUrl,
} from "~/utils/urls";
import type { LinkEmbedData } from "../chat-types";
import * as LinkEmbeds from "../core/LinkEmbeds";
import styles from "./LinkEmbedCards.module.css";

const RECENT_EMBED_FRESH_MS = 60_000;
const DATE_OPTIONS: Intl.DateTimeFormatOptions = {
	day: "numeric",
	month: "short",
	year: "numeric",
};
const DATE_TIME_OPTIONS: Intl.DateTimeFormatOptions = {
	day: "numeric",
	month: "short",
	hour: "numeric",
	minute: "numeric",
};

// lazy so the WebGL renderer stays out of the chat's bundle until a trophy link is shown
const LazyTrophy = React.lazy(() =>
	import("~/features/trophies/components/Trophy").then((module) => ({
		default: module.Trophy,
	})),
);
const MAX_MEMBERS_SHOWN = 8;
const MAX_WEAPONS_SHOWN = 16;

// virtualized message rows unmount when scrolled away, this keeps a row scrolled back to from loading again
const recentEmbeds = new Map<
	string,
	{ embed: LinkEmbedData | null; fetchedAt: number }
>();

/** Cards under a message for its links to this site, see `LinkEmbeds`. */
export function LinkEmbedCards({ text }: { text: string }) {
	const embeds = LinkEmbeds.forText(text, Config.siteDomain);
	if (embeds.length === 0) return null;

	return (
		<div className={styles.embeds} data-testid="chat-link-embeds">
			{embeds.map((embed) =>
				LinkEmbeds.isRemote(embed.target) ? (
					<RemoteEmbed
						key={embed.key}
						target={embed.target}
						path={embed.path}
					/>
				) : (
					<BuildEmbed key={embed.key} target={embed.target} path={embed.path} />
				),
			)}
		</div>
	);
}

function RemoteEmbed({
	target,
	path,
}: {
	target: LinkEmbeds.RemoteTarget;
	path: string;
}) {
	const embed = useLinkEmbed(target);

	if (embed === null) return null;
	if (embed === undefined) return <EmbedSkeleton target={target} />;

	switch (embed.type) {
		case "user":
			return <UserEmbed embed={embed} path={path} />;
		case "tournament":
			return (
				<TournamentEmbed
					embed={embed}
					path={path}
					tournamentId={(target as { tournamentId: number }).tournamentId}
				/>
			);
		case "tournamentTeam":
			return (
				<TournamentTeamEmbed
					embed={embed}
					path={path}
					tournamentId={(target as { tournamentId: number }).tournamentId}
				/>
			);
		case "tournamentMatch":
			return <TournamentMatchEmbed embed={embed} path={path} />;
		case "team":
			return <TeamEmbed embed={embed} path={path} />;
		case "tournamentBracket":
			return <TournamentBracketEmbed embed={embed} path={path} />;
		case "userSeasons":
			return <UserSeasonsEmbed embed={embed} path={path} />;
		case "userResults":
			return <UserResultsEmbed embed={embed} path={path} />;
		case "organization":
			return <OrganizationEmbed embed={embed} path={path} />;
		case "sendouqMatch":
			return <SendouQMatchEmbed embed={embed} path={path} />;
		case "scrim":
			return <ScrimEmbed embed={embed} path={path} />;
		case "lobby":
			return <LobbyEmbed embed={embed} path={path} />;
		case "article":
			return <ArticleEmbed embed={embed} path={path} />;
		case "vod":
			return <VodEmbed embed={embed} path={path} />;
		case "badge":
			return <BadgeEmbed embed={embed} path={path} />;
		case "trophy":
			return <TrophyEmbed embed={embed} path={path} />;
	}
}

function UserEmbed({
	embed,
	path,
}: {
	embed: Extract<LinkEmbedData, { type: "user" }>;
	path: string;
}) {
	const { t } = useTranslation(["common"]);
	const { card } = embed;

	return (
		<Embed
			header={
				<EmbedHeader
					image={<Avatar user={card} size="xxsm" />}
					title={
						<UserCard data={card} className={styles.titleButton}>
							<span className={styles.truncate}>{card.username}</span>
						</UserCard>
					}
					subtitle={
						card.pronouns
							? `${card.pronouns.subject}/${card.pronouns.object}`
							: null
					}
				/>
			}
			body={
				card.shortBio ? <p className={styles.bio}>{card.shortBio}</p> : null
			}
			footer={
				<>
					<UserCard data={card} className={styles.footerAction}>
						<IdCard aria-hidden />
						{t("common:chat.embed.profileCard")}
					</UserCard>
					<FooterLink to={path} icon={<ArrowUpRight />}>
						{t("common:chat.embed.profile")}
					</FooterLink>
				</>
			}
		/>
	);
}

function TournamentEmbed({
	embed,
	path,
	tournamentId,
}: {
	embed: Extract<LinkEmbedData, { type: "tournament" }>;
	path: string;
	tournamentId: number;
}) {
	const { t } = useTranslation(["common"]);

	return (
		<Embed
			header={
				<EmbedHeader
					image={<Avatar url={embed.logoUrl} size="xxsm" />}
					title={<TitleLink to={path}>{embed.name}</TitleLink>}
					subtitle={
						<>
							{embed.status === "UPCOMING" ? (
								<LocaleTime
									date={embed.startsAt}
									options={{
										day: "numeric",
										month: "short",
										hour: "numeric",
										minute: "numeric",
									}}
									inline
								/>
							) : (
								statusText(t, embed.status)
							)}
							{" · "}
							{t("common:chat.embed.teamsCount", { count: embed.teamsCount })}
						</>
					}
				/>
			}
			footer={
				<>
					<FooterLink
						to={tournamentBracketsPage({ tournamentId })}
						icon={<Network />}
					>
						{t("common:chat.embed.brackets")}
					</FooterLink>
					<FooterLink to={tournamentTeamsPage(tournamentId)} icon={<Users />}>
						{t("common:chat.embed.teams")}
					</FooterLink>
				</>
			}
		/>
	);
}

function TournamentTeamEmbed({
	embed,
	path,
	tournamentId,
}: {
	embed: Extract<LinkEmbedData, { type: "tournamentTeam" }>;
	path: string;
	tournamentId: number;
}) {
	const { t } = useTranslation(["common"]);

	return (
		<Embed
			header={
				<EmbedHeader
					image={
						<Avatar
							url={embed.logoUrl}
							identiconInput={embed.name}
							size="xxsm"
						/>
					}
					title={<TitleLink to={path}>{embed.name}</TitleLink>}
					subtitle={[
						embed.seed !== null
							? t("common:chat.embed.seed", { seed: embed.seed })
							: null,
						embed.tournamentName,
					]
						.filter(Boolean)
						.join(" · ")}
				/>
			}
			body={
				embed.members.length > 0 ? <Members members={embed.members} /> : null
			}
			footer={
				<>
					<FooterLink to={path} icon={<ArrowUpRight />}>
						{t("common:chat.embed.viewTeam")}
					</FooterLink>
					<FooterLink to={tournamentPage(tournamentId)} icon={<Trophy />}>
						{t("common:chat.link.tournament")}
					</FooterLink>
				</>
			}
		/>
	);
}

function TournamentMatchEmbed({
	embed,
	path,
}: {
	embed: Extract<LinkEmbedData, { type: "tournamentMatch" }>;
	path: string;
}) {
	const { t } = useTranslation(["common"]);

	return (
		<Embed
			header={
				<EmbedHeader
					image={<Avatar url={embed.logoUrl} size="xxsm" />}
					title={<TitleLink to={path}>{embed.tournamentName}</TitleLink>}
					subtitle={[embed.roundName, embed.bracketName]
						.filter(Boolean)
						.join(" · ")}
				/>
			}
			body={
				<ul className={styles.scoreboard}>
					{embed.teams.map((team, idx) => (
						<li
							key={idx}
							className={clsx(styles.scoreboardRow, {
								[styles.winner]: team.isWinner,
							})}
						>
							<Avatar
								url={team.logoUrl}
								identiconInput={team.name}
								size="xxxsm"
							/>
							<span className={styles.truncate}>{team.name}</span>
							<span className={styles.score}>{team.score}</span>
						</li>
					))}
				</ul>
			}
			footer={
				<>
					<span className={styles.footerStatus}>
						{statusText(t, embed.status)}
					</span>
					<FooterLink to={path} icon={<Swords />}>
						{t("common:chat.embed.openMatch")}
					</FooterLink>
				</>
			}
		/>
	);
}

function TeamEmbed({
	embed,
	path,
}: {
	embed: Extract<LinkEmbedData, { type: "team" }>;
	path: string;
}) {
	const { t } = useTranslation(["common"]);

	return (
		<Embed
			header={
				<EmbedHeader
					image={
						<Avatar
							url={embed.avatarUrl}
							identiconInput={embed.name}
							size="xxsm"
						/>
					}
					title={<TitleLink to={path}>{embed.name}</TitleLink>}
					subtitle={t("common:chat.embed.membersCount", {
						count: embed.members.length,
					})}
				/>
			}
			body={
				embed.members.length > 0 ? <Members members={embed.members} /> : null
			}
			footer={
				<FooterLink to={path} icon={<ArrowUpRight />}>
					{t("common:chat.embed.viewTeam")}
				</FooterLink>
			}
		/>
	);
}

function BuildEmbed({
	target,
	path,
}: {
	target: Extract<LinkEmbeds.Target, { type: "build" }>;
	path: string;
}) {
	const { t } = useTranslation(["common", "weapons", "game-misc"]);

	return (
		<Embed
			header={
				<EmbedHeader
					image={
						<img
							src={`${mainWeaponImageUrl(target.weaponId)}.avif`}
							alt=""
							width={32}
							height={32}
						/>
					}
					title={
						<TitleLink to={path}>
							{t(`weapons:MAIN_${target.weaponId}`)}
						</TitleLink>
					}
				/>
			}
			body={
				<div className={styles.abilities}>
					{target.build.map((gear, gearIdx) => (
						<div key={gearIdx} className={styles.gear}>
							{gear.map((ability, abilityIdx) => (
								<img
									key={abilityIdx}
									src={`${abilityImageUrl(ability)}.avif`}
									alt={
										ability === "UNKNOWN"
											? ""
											: t(`game-misc:ABILITY_${ability}`)
									}
									title={
										ability === "UNKNOWN"
											? undefined
											: t(`game-misc:ABILITY_${ability}`)
									}
									className={
										abilityIdx === 0 ? styles.mainAbility : styles.subAbility
									}
								/>
							))}
						</div>
					))}
				</div>
			}
			footer={
				<FooterLink to={path} icon={<Calculator />}>
					{t("common:chat.embed.openInAnalyzer")}
				</FooterLink>
			}
		/>
	);
}

function TournamentBracketEmbed({
	embed,
	path,
}: {
	embed: Extract<LinkEmbedData, { type: "tournamentBracket" }>;
	path: string;
}) {
	const { t } = useTranslation(["common", "forms"]);
	const progress =
		embed.setsTotal > 0 ? (embed.setsDone / embed.setsTotal) * 100 : 0;

	return (
		<Embed
			header={
				<EmbedHeader
					image={<Avatar url={embed.logoUrl} size="xxsm" />}
					title={<TitleLink to={path}>{embed.bracketName}</TitleLink>}
					subtitle={`${embed.tournamentName} · ${t(`forms:options.format.${embed.bracketType}`)}`}
				/>
			}
			body={
				embed.status === "UPCOMING" ? null : (
					<div className={styles.progress}>
						<div
							className={styles.progressBar}
							role="progressbar"
							aria-valuemin={0}
							aria-valuemax={embed.setsTotal}
							aria-valuenow={embed.setsDone}
							aria-label={t("common:chat.embed.setsPlayed", {
								done: embed.setsDone,
								total: embed.setsTotal,
							})}
						>
							<div
								className={styles.progressFill}
								style={{ width: `${progress}%` }}
							/>
						</div>
						<span className={styles.progressText}>
							{t("common:chat.embed.setsPlayed", {
								done: embed.setsDone,
								total: embed.setsTotal,
							})}
						</span>
					</div>
				)
			}
			footer={
				<>
					<span className={styles.footerStatus}>
						{statusText(t, embed.status)}
					</span>
					<FooterLink to={path} icon={<Network />}>
						{t("common:chat.embed.openBracket")}
					</FooterLink>
				</>
			}
		/>
	);
}

function UserSeasonsEmbed({
	embed,
	path,
}: {
	embed: Extract<LinkEmbedData, { type: "userSeasons" }>;
	path: string;
}) {
	const { t } = useTranslation(["common"]);

	return (
		<Embed
			header={
				<EmbedHeader
					image={<Avatar user={embed.user} size="xxsm" />}
					title={<TitleLink to={path}>{embed.user.username}</TitleLink>}
					subtitle={
						embed.season !== null
							? t("common:chat.embed.season", { season: embed.season })
							: t("common:chat.embed.noSeasons")
					}
				/>
			}
			body={
				embed.season === null ? null : embed.rank ? (
					<div className={styles.rank}>
						<TierImage tier={embed.rank.tier} width={40} />
						<span className={styles.rankText}>
							<span className={styles.rankTier}>
								{embed.rank.tier.name}
								{embed.rank.tier.isPlus ? "+" : ""}
							</span>
							<span className={styles.subtitle}>
								{[
									t("common:chat.embed.sp", { sp: embed.rank.sp }),
									embed.rank.leaderboardPlacement
										? t("common:chat.embed.leaderboardPlacement", {
												placement: embed.rank.leaderboardPlacement,
											})
										: null,
								]
									.filter(Boolean)
									.join(" · ")}
							</span>
						</span>
					</div>
				) : (
					<p className={styles.muted}>{t("common:chat.embed.notRankedYet")}</p>
				)
			}
			footer={
				<FooterLink to={path} icon={<ArrowUpRight />}>
					{t("common:chat.embed.seasons")}
				</FooterLink>
			}
		/>
	);
}

function UserResultsEmbed({
	embed,
	path,
}: {
	embed: Extract<LinkEmbedData, { type: "userResults" }>;
	path: string;
}) {
	const { t } = useTranslation(["common"]);

	return (
		<Embed
			header={
				<EmbedHeader
					image={<Avatar user={embed.user} size="xxsm" />}
					title={<TitleLink to={path}>{embed.user.username}</TitleLink>}
					subtitle={t("common:chat.embed.latestResults")}
				/>
			}
			body={
				embed.results.length > 0 ? (
					<ul className={styles.results}>
						{embed.results.map((result, idx) => (
							<li key={idx} className={styles.result}>
								<span className={styles.resultPlacement}>
									<Placement placement={result.placement} size={18} />
								</span>
								<span className={styles.truncate}>{result.eventName}</span>
								<LocaleTime
									date={result.startsAt}
									options={DATE_OPTIONS}
									inline
									className={styles.resultDate}
								/>
							</li>
						))}
					</ul>
				) : (
					<p className={styles.muted}>{t("common:chat.embed.noResults")}</p>
				)
			}
			footer={
				<FooterLink to={path} icon={<ArrowUpRight />}>
					{t("common:chat.embed.allResults")}
				</FooterLink>
			}
		/>
	);
}

function OrganizationEmbed({
	embed,
	path,
}: {
	embed: Extract<LinkEmbedData, { type: "organization" }>;
	path: string;
}) {
	const { t } = useTranslation(["common"]);
	const { nextEvent } = embed;

	return (
		<Embed
			header={
				<EmbedHeader
					image={
						<Avatar
							url={embed.avatarUrl}
							identiconInput={embed.name}
							size="xxsm"
						/>
					}
					title={<TitleLink to={path}>{embed.name}</TitleLink>}
					subtitle={t("common:chat.link.organization")}
				/>
			}
			body={
				nextEvent ? (
					<Link
						to={
							nextEvent.tournamentId
								? tournamentPage(nextEvent.tournamentId)
								: calendarEventPage(nextEvent.eventId)
						}
						className={styles.nextEvent}
					>
						<Avatar url={nextEvent.logoUrl} size="xxxsm" />
						<span className={styles.headerText}>
							<span className={styles.truncate}>{nextEvent.name}</span>
							<span className={styles.subtitle}>
								{t("common:chat.embed.nextEvent")}{" "}
								<LocaleTime
									date={nextEvent.startsAt}
									options={DATE_TIME_OPTIONS}
									inline
								/>
							</span>
						</span>
					</Link>
				) : null
			}
			footer={
				<FooterLink to={path} icon={<ArrowUpRight />}>
					{t("common:chat.embed.viewOrganization")}
				</FooterLink>
			}
		/>
	);
}

function SendouQMatchEmbed({
	embed,
	path,
}: {
	embed: Extract<LinkEmbedData, { type: "sendouqMatch" }>;
	path: string;
}) {
	const { t } = useTranslation(["common"]);

	return (
		<Embed
			header={
				<EmbedHeader
					image={<NavIcon name="sendouq" />}
					title={
						<TitleLink to={path}>
							{t("common:chat.embed.sendouqMatch", { id: embed.matchId })}
						</TitleLink>
					}
					subtitle={
						<LocaleTime
							date={embed.createdAt}
							options={DATE_TIME_OPTIONS}
							inline
						/>
					}
				/>
			}
			body={
				<ul className={styles.scoreboard}>
					{embed.groups.map((group, idx) => (
						<li
							key={idx}
							className={clsx(styles.scoreboardRow, {
								[styles.winner]: group.isWinner,
							})}
						>
							<AvatarStack users={group.members} />
							<span className={styles.truncate}>
								{group.teamName ??
									group.members.map((member) => member.username).join(", ")}
							</span>
							<span className={styles.score}>{group.score}</span>
						</li>
					))}
				</ul>
			}
			footer={
				<>
					<span className={styles.footerStatus}>
						{embed.status === "ONGOING"
							? t("common:chat.embed.inProgress")
							: embed.status === "REPORTED"
								? t("common:chat.embed.awaitingConfirmation")
								: embed.status === "CONFIRMED"
									? t("common:chat.embed.finished")
									: t("common:chat.embed.canceled")}
					</span>
					<FooterLink to={path} icon={<Swords />}>
						{t("common:chat.embed.openMatch")}
					</FooterLink>
				</>
			}
		/>
	);
}

function ScrimEmbed({
	embed,
	path,
}: {
	embed: Extract<LinkEmbedData, { type: "scrim" }>;
	path: string;
}) {
	const { t } = useTranslation(["common"]);
	const [sideOne, sideTwo] = embed.sides;

	return (
		<Embed
			header={
				<EmbedHeader
					image={<NavIcon name="scrims" />}
					title={
						<TitleLink to={path}>
							{t("common:chat.embed.versus", {
								one: sideOne.name,
								two: sideTwo.name,
							})}
						</TitleLink>
					}
					subtitle={
						<LocaleTime
							date={embed.startsAt}
							options={DATE_TIME_OPTIONS}
							inline
						/>
					}
				/>
			}
			body={
				<ul className={styles.scoreboard}>
					{embed.sides.map((side, idx) => (
						<li key={idx} className={styles.scoreboardRow}>
							{side.avatarUrl ? (
								<Avatar url={side.avatarUrl} size="xxxsm" />
							) : (
								<AvatarStack users={side.members} />
							)}
							<span className={styles.truncate}>
								{side.members.map((member) => member.username).join(", ")}
							</span>
							<span />
						</li>
					))}
				</ul>
			}
			footer={
				<>
					<span className={styles.footerStatus}>
						{embed.status === "BOOKED"
							? t("common:chat.embed.booked")
							: embed.status === "PLAYED"
								? t("common:chat.embed.played")
								: t("common:chat.embed.canceled")}
					</span>
					<FooterLink to={path} icon={<ArrowUpRight />}>
						{t("common:chat.embed.openScrim")}
					</FooterLink>
				</>
			}
		/>
	);
}

function LobbyEmbed({
	embed,
	path,
}: {
	embed: Extract<LinkEmbedData, { type: "lobby" }>;
	path: string;
}) {
	const { t } = useTranslation(["common", "forms"]);

	return (
		<Embed
			header={
				<EmbedHeader
					image={<NavIcon name="lobbies" />}
					title={<TitleLink to={path}>{embed.name}</TitleLink>}
					subtitle={`${t(`forms:options.lobbyLabel.${embed.label}`)} · ${embed.hostUsername}`}
				/>
			}
			body={
				<div className={styles.lobby}>
					<span className={styles.modes}>
						{embed.modes.map((mode) => (
							<ModeImage key={mode} mode={mode} size={20} />
						))}
					</span>
					<span className={styles.lobbyDetail}>
						{t("common:chat.embed.players", {
							current: embed.playerCount,
							max: embed.roomSize,
						})}
					</span>
					<LocaleTime
						date={embed.startsAt}
						options={DATE_TIME_OPTIONS}
						inline
						className={styles.lobbyDetail}
					/>
				</div>
			}
			footer={
				<>
					<span className={styles.footerStatus}>
						{statusText(t, embed.status)}
					</span>
					<FooterLink to={path} icon={<ArrowUpRight />}>
						{t("common:chat.embed.openLobby")}
					</FooterLink>
				</>
			}
		/>
	);
}

function ArticleEmbed({
	embed,
	path,
}: {
	embed: Extract<LinkEmbedData, { type: "article" }>;
	path: string;
}) {
	const { t } = useTranslation(["common"]);

	return (
		<Embed
			header={
				<EmbedHeader
					image={<NavIcon name="articles" />}
					title={<TitleLink to={path}>{embed.title}</TitleLink>}
					subtitle={
						<>
							{embed.authors.join(", ")} ·{" "}
							<LocaleTime
								date={new Date(embed.date)}
								options={DATE_OPTIONS}
								inline
							/>
						</>
					}
				/>
			}
			flushBody
			body={
				<>
					<CoverImage to={path} src={articlePreviewUrl(embed.slug)} />
					{embed.description ? (
						<p className={clsx(styles.bio, styles.flushText)}>
							{embed.description}
						</p>
					) : null}
				</>
			}
			footer={
				<FooterLink to={path} icon={<BookOpen />}>
					{t("common:chat.embed.readArticle")}
				</FooterLink>
			}
		/>
	);
}

function VodEmbed({
	embed,
	path,
}: {
	embed: Extract<LinkEmbedData, { type: "vod" }>;
	path: string;
}) {
	const { t } = useTranslation(["common"]);
	const povName =
		typeof embed.pov === "string" ? embed.pov : embed.pov?.username;

	return (
		<Embed
			header={
				<EmbedHeader
					image={<NavIcon name="vods" />}
					title={<TitleLink to={path}>{embed.title}</TitleLink>}
					subtitle={
						<>
							{povName ? `${povName} · ` : null}
							<LocaleTime
								date={embed.publishedAt}
								options={DATE_OPTIONS}
								inline
							/>
						</>
					}
				/>
			}
			flushBody
			body={
				<>
					<CoverImage
						to={path}
						src={youtubeThumbnailUrl(embed.youtubeId, "mqdefault")}
					/>
					{embed.weapons.length > 0 ? (
						<div className={styles.weapons}>
							{embed.weapons.slice(0, MAX_WEAPONS_SHOWN).map((weaponId) => (
								<WeaponImage
									key={weaponId}
									weaponSplId={weaponId}
									variant="build"
									size={24}
								/>
							))}
							{embed.weapons.length > MAX_WEAPONS_SHOWN ? (
								<span className={styles.moreWeapons}>
									+{embed.weapons.length - MAX_WEAPONS_SHOWN}
								</span>
							) : null}
						</div>
					) : null}
				</>
			}
			footer={
				<FooterLink to={path} icon={<Play />}>
					{t("common:chat.embed.watchVod")}
				</FooterLink>
			}
		/>
	);
}

function BadgeEmbed({
	embed,
	path,
}: {
	embed: Extract<LinkEmbedData, { type: "badge" }>;
	path: string;
}) {
	const { t } = useTranslation(["common"]);

	return (
		<Embed
			header={
				<EmbedHeader
					image={<Badge badge={embed} size={32} isAnimated={false} />}
					title={<TitleLink to={path}>{embed.displayName}</TitleLink>}
					subtitle={[
						t("common:chat.embed.ownersCount", { count: embed.ownerCount }),
						embed.author
							? t("common:chat.embed.madeBy", {
									username: embed.author.username,
								})
							: null,
					]
						.filter(Boolean)
						.join(" · ")}
				/>
			}
			body={
				<div className={styles.showcase}>
					<Badge badge={embed} size={80} isAnimated />
				</div>
			}
			footer={
				<FooterLink to={path} icon={<ArrowUpRight />}>
					{t("common:chat.embed.viewBadge")}
				</FooterLink>
			}
		/>
	);
}

function TrophyEmbed({
	embed,
	path,
}: {
	embed: Extract<LinkEmbedData, { type: "trophy" }>;
	path: string;
}) {
	const { t } = useTranslation(["common"]);

	return (
		<Embed
			header={
				<EmbedHeader
					image={<NavIcon name="trophies" />}
					title={<TitleLink to={path}>{embed.name}</TitleLink>}
					subtitle={[
						embed.organizationName,
						t("common:chat.embed.ownersCount", { count: embed.ownerCount }),
					]
						.filter(Boolean)
						.join(" · ")}
				/>
			}
			body={
				<div className={clsx(styles.showcase, styles.trophy)}>
					<React.Suspense fallback={null}>
						<LazyTrophy model={embed.model} code={embed.code} liveOnInteract />
					</React.Suspense>
				</div>
			}
			footer={
				<FooterLink to={path} icon={<Trophy />}>
					{t("common:chat.embed.viewTrophy")}
				</FooterLink>
			}
		/>
	);
}

/** A cover image leading to the page, left out when it fails to load (not every article has one). */
function CoverImage({ to, src }: { to: string; src: string }) {
	const [failed, setFailed] = React.useState(false);

	if (failed) return null;

	return (
		<Link to={to} tabIndex={-1} aria-hidden className={styles.coverLink}>
			<img
				src={src}
				alt=""
				className={styles.cover}
				loading="lazy"
				onError={() => setFailed(true)}
				// an image failing before hydration fires its error before React listens
				ref={(img) => {
					if (img?.complete && img.naturalWidth === 0) setFailed(true);
				}}
			/>
		</Link>
	);
}

function NavIcon({ name }: { name: NavIconName }) {
	return <img src={`${navIconUrl(name)}.avif`} alt="" width={32} height={32} />;
}

function AvatarStack({ users }: { users: CommonUser[] }) {
	return (
		<span className={styles.avatarStack}>
			{users.slice(0, 4).map((user) => (
				<Avatar key={user.id} user={user} size="xxxsm" />
			))}
		</span>
	);
}

function Members({ members }: { members: CommonUser[] }) {
	const { t } = useTranslation(["common"]);
	const shown = members.slice(0, MAX_MEMBERS_SHOWN);
	const hiddenCount = members.length - shown.length;

	return (
		<ul className={styles.members}>
			{shown.map((member) => (
				<li key={member.id} className={styles.member}>
					<Avatar user={member} size="xxxsm" />
					<span className={styles.truncate}>{member.username}</span>
				</li>
			))}
			{hiddenCount > 0 ? (
				<li className={styles.moreMembers}>
					{t("common:chat.embed.moreMembers", { count: hiddenCount })}
				</li>
			) : null}
		</ul>
	);
}

/** A card of up to three sections, each optional, split by dividers: a summary, rich content and links/actions. */
function Embed({
	header,
	body,
	flushBody = false,
	footer,
}: {
	header?: React.ReactNode;
	body?: React.ReactNode;
	/** The body's content runs to the card's edges, e.g. a cover image. */
	flushBody?: boolean;
	footer?: React.ReactNode;
}) {
	return (
		<div className={styles.embed}>
			{header ? <div className={styles.header}>{header}</div> : null}
			{body ? (
				<div className={clsx(styles.body, { [styles.bodyFlush]: flushBody })}>
					{body}
				</div>
			) : null}
			{footer ? <div className={styles.footer}>{footer}</div> : null}
		</div>
	);
}

function EmbedHeader({
	image,
	title,
	subtitle,
}: {
	image: React.ReactNode;
	title: React.ReactNode;
	subtitle?: React.ReactNode;
}) {
	return (
		<>
			<span className={styles.image}>{image}</span>
			<span className={styles.headerText}>
				<span className={styles.title}>{title}</span>
				{subtitle ? <span className={styles.subtitle}>{subtitle}</span> : null}
			</span>
		</>
	);
}

function TitleLink({
	to,
	children,
}: {
	to: string;
	children: React.ReactNode;
}) {
	return (
		<Link to={to} className={styles.titleLink}>
			{children}
		</Link>
	);
}

function FooterLink({
	to,
	icon,
	children,
}: {
	to: string;
	icon: React.ReactElement<{ "aria-hidden"?: boolean }>;
	children: React.ReactNode;
}) {
	return (
		<Link to={to} className={styles.footerAction}>
			{React.cloneElement(icon, { "aria-hidden": true })}
			{children}
		</Link>
	);
}

function EmbedSkeleton({ target }: { target: LinkEmbeds.RemoteTarget }) {
	return (
		<div className={clsx(styles.embed, styles.skeleton)} aria-hidden>
			<div className={styles.header}>
				<span className={styles.image} />
				<span className={styles.headerText}>
					<span className={styles.title} />
					<span className={styles.subtitle} />
				</span>
			</div>
			{target.type === "tournamentMatch" ? (
				<div className={styles.body}>
					<ul className={styles.scoreboard}>
						<li className={styles.scoreboardRow} />
						<li className={styles.scoreboardRow} />
					</ul>
				</div>
			) : null}
			<div className={styles.footer}>
				<span className={styles.footerAction} />
			</div>
		</div>
	);
}

function statusText(
	t: ReturnType<typeof useTranslation<["common"]>>["t"],
	status: "UPCOMING" | "ONGOING" | "FINISHED",
) {
	switch (status) {
		case "UPCOMING":
			return t("common:chat.embed.notStarted");
		case "ONGOING":
			return t("common:chat.embed.inProgress");
		case "FINISHED":
			return t("common:chat.embed.finished");
	}
}

/** `undefined` while loading, `null` when the link gets no card. */
function useLinkEmbed(target: LinkEmbeds.RemoteTarget) {
	const url = LinkEmbeds.resourceUrl(target);
	const fetcher = useFetcher<{ embed: LinkEmbedData | null }>({
		key: `link-embed:${url}`,
	});

	React.useEffect(() => {
		if (fetcher.data) {
			recentEmbeds.set(url, {
				embed: fetcher.data.embed,
				fetchedAt: Date.now(),
			});
			return;
		}
		if (fetcher.state !== "idle") return;

		const recent = recentEmbeds.get(url);
		if (recent && Date.now() - recent.fetchedAt < RECENT_EMBED_FRESH_MS) {
			return;
		}

		fetcher.load(url);
	}, [fetcher, url]);

	return fetcher.data ? fetcher.data.embed : recentEmbeds.get(url)?.embed;
}
