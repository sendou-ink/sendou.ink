import type { JSX } from "@solidjs/web";
import type { TFunction } from "i18next";
import {
	type Accessor,
	children,
	createEffect,
	createMemo,
	createSignal,
	For,
	Loading,
	lazy,
	Match,
	onSettled,
	Show,
	Switch,
} from "solid-js";
import { Avatar } from "~/components/Avatar";
import { Badge } from "~/components/Badge";
import { ModeImage, TierImage, WeaponImage } from "~/components/Image";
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
} from "~/components/icons/lucide";
import { LocaleTime } from "~/components/LocaleTime";
import { Placement } from "~/components/Placement";
import { Config } from "~/config";
import { tournamentLandingPage } from "~/features/tournament/tournament-urls";
import { tournamentBracketsPage } from "~/features/tournament-bracket/tournament-bracket-urls";
import { UserCard } from "~/features/user-card/components/UserCard";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { CommonUser } from "~/utils/kysely.server";
import { logger } from "~/utils/logger";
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
import * as chatQueries from "../api/chat-queries";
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
const LazyTrophy = lazy(() => import("~/features/trophies/components/Trophy"), {
	export: "Trophy",
});
const MAX_MEMBERS_SHOWN = 8;
const MAX_WEAPONS_SHOWN = 16;

interface RecentEmbed {
	/** The card data loaded last, `undefined` until the first load. */
	embed: LinkEmbedData | null | undefined;
	request: Promise<LinkEmbedData | null | undefined>;
	requestedAt: number;
}

// browser only: virtualized message rows unmount when scrolled away, this keeps a row scrolled back to from
// loading again, and messages linking the same page share one load
const recentEmbeds = new Map<string, RecentEmbed>();

type EmbedOf<T extends LinkEmbedData["type"]> = Extract<
	LinkEmbedData,
	{ type: T }
>;

/** Cards under a message for its links to this site, see `LinkEmbeds`. */
export function LinkEmbedCards(props: { text: string }) {
	const embeds = createMemo(() =>
		LinkEmbeds.forText(props.text, Config.siteDomain),
	);

	return (
		<Show when={embeds().length > 0}>
			<div class={styles.embeds} data-testid="chat-link-embeds">
				<For each={embeds()} keyed={(embed) => embed.key}>
					{(embed) => {
						const remoteTarget = () => {
							const target = embed().target;
							return LinkEmbeds.isRemote(target) ? target : null;
						};
						const buildTarget = () => {
							const target = embed().target;
							return target.type === "build" ? target : null;
						};

						return (
							<Switch>
								<Match when={remoteTarget()}>
									{(target) => (
										<RemoteEmbed target={target()} path={embed().path} />
									)}
								</Match>
								<Match when={buildTarget()}>
									{(target) => (
										<BuildEmbed target={target()} path={embed().path} />
									)}
								</Match>
							</Switch>
						);
					}}
				</For>
			</div>
		</Show>
	);
}

function RemoteEmbed(props: { target: LinkEmbeds.RemoteTarget; path: string }) {
	const embed = useLinkEmbed(() => props.target);
	const tournamentId = () =>
		(props.target as { tournamentId: number }).tournamentId;
	const ofType = <T extends LinkEmbedData["type"]>(type: T) => {
		const current = embed();
		return current?.type === type ? (current as EmbedOf<T>) : null;
	};

	return (
		<Switch>
			<Match when={embed() === undefined}>
				<EmbedSkeleton target={props.target} />
			</Match>
			<Match when={ofType("user")}>
				{(e) => <UserEmbed embed={e()} path={props.path} />}
			</Match>
			<Match when={ofType("tournament")}>
				{(e) => (
					<TournamentEmbed
						embed={e()}
						path={props.path}
						tournamentId={tournamentId()}
					/>
				)}
			</Match>
			<Match when={ofType("tournamentTeam")}>
				{(e) => (
					<TournamentTeamEmbed
						embed={e()}
						path={props.path}
						tournamentId={tournamentId()}
					/>
				)}
			</Match>
			<Match when={ofType("tournamentMatch")}>
				{(e) => <TournamentMatchEmbed embed={e()} path={props.path} />}
			</Match>
			<Match when={ofType("team")}>
				{(e) => <TeamEmbed embed={e()} path={props.path} />}
			</Match>
			<Match when={ofType("tournamentBracket")}>
				{(e) => <TournamentBracketEmbed embed={e()} path={props.path} />}
			</Match>
			<Match when={ofType("userSeasons")}>
				{(e) => <UserSeasonsEmbed embed={e()} path={props.path} />}
			</Match>
			<Match when={ofType("userResults")}>
				{(e) => <UserResultsEmbed embed={e()} path={props.path} />}
			</Match>
			<Match when={ofType("organization")}>
				{(e) => <OrganizationEmbed embed={e()} path={props.path} />}
			</Match>
			<Match when={ofType("sendouqMatch")}>
				{(e) => <SendouQMatchEmbed embed={e()} path={props.path} />}
			</Match>
			<Match when={ofType("scrim")}>
				{(e) => <ScrimEmbed embed={e()} path={props.path} />}
			</Match>
			<Match when={ofType("lobby")}>
				{(e) => <LobbyEmbed embed={e()} path={props.path} />}
			</Match>
			<Match when={ofType("article")}>
				{(e) => <ArticleEmbed embed={e()} path={props.path} />}
			</Match>
			<Match when={ofType("vod")}>
				{(e) => <VodEmbed embed={e()} path={props.path} />}
			</Match>
			<Match when={ofType("badge")}>
				{(e) => <BadgeEmbed embed={e()} path={props.path} />}
			</Match>
			<Match when={ofType("trophy")}>
				{(e) => <TrophyEmbed embed={e()} path={props.path} />}
			</Match>
		</Switch>
	);
}

function UserEmbed(props: { embed: EmbedOf<"user">; path: string }) {
	const { t } = useTranslation(["common"]);

	return (
		<Embed
			header={
				<EmbedHeader
					image={<Avatar user={props.embed.card} size="xxsm" />}
					title={
						<UserCard data={props.embed.card} class={styles.titleButton}>
							<span class={styles.truncate}>{props.embed.card.username}</span>
						</UserCard>
					}
					subtitle={
						props.embed.card.pronouns
							? `${props.embed.card.pronouns.subject}/${props.embed.card.pronouns.object}`
							: null
					}
				/>
			}
			body={
				props.embed.card.shortBio ? (
					<p class={styles.bio}>{props.embed.card.shortBio}</p>
				) : null
			}
			footer={
				<>
					<UserCard data={props.embed.card} class={styles.footerAction}>
						<IdCard />
						{t("common:chat.embed.profileCard")}
					</UserCard>
					<FooterLink to={props.path} icon={<ArrowUpRight />}>
						{t("common:chat.embed.profile")}
					</FooterLink>
				</>
			}
		/>
	);
}

function TournamentEmbed(props: {
	embed: EmbedOf<"tournament">;
	path: string;
	tournamentId: number;
}) {
	const { t } = useTranslation(["common"]);
	const titlePath = () =>
		props.path === tournamentPage(props.tournamentId)
			? tournamentLandingPage({
					tournamentId: props.tournamentId,
					status: props.embed.status,
				})
			: props.path;

	return (
		<Embed
			header={
				<EmbedHeader
					image={<Avatar url={props.embed.logoUrl} size="xxsm" />}
					title={<TitleLink to={titlePath()}>{props.embed.name}</TitleLink>}
					subtitle={
						<>
							{props.embed.status === "UPCOMING" ? (
								<LocaleTime
									date={props.embed.startsAt}
									options={DATE_TIME_OPTIONS}
									inline
								/>
							) : (
								statusText(t, props.embed.status)
							)}
							{" · "}
							{t("common:chat.embed.teamsCount", {
								count: props.embed.teamsCount,
							})}
						</>
					}
				/>
			}
			footer={
				<>
					<FooterLink
						to={tournamentBracketsPage({ tournamentId: props.tournamentId })}
						icon={<Network />}
					>
						{t("common:chat.embed.brackets")}
					</FooterLink>
					<FooterLink
						to={tournamentTeamsPage(props.tournamentId)}
						icon={<Users />}
					>
						{t("common:chat.embed.teams")}
					</FooterLink>
				</>
			}
		/>
	);
}

function TournamentTeamEmbed(props: {
	embed: EmbedOf<"tournamentTeam">;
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
							url={props.embed.logoUrl}
							identiconInput={props.embed.name}
							size="xxsm"
						/>
					}
					title={<TitleLink to={props.path}>{props.embed.name}</TitleLink>}
					subtitle={[
						props.embed.seed !== null
							? t("common:chat.embed.seed", { seed: props.embed.seed })
							: null,
						props.embed.tournamentName,
					]
						.filter(Boolean)
						.join(" · ")}
				/>
			}
			body={
				props.embed.members.length > 0 ? (
					<Members members={props.embed.members} />
				) : null
			}
			footer={
				<>
					<FooterLink to={props.path} icon={<ArrowUpRight />}>
						{t("common:chat.embed.viewTeam")}
					</FooterLink>
					<FooterLink
						to={tournamentLandingPage({
							tournamentId: props.tournamentId,
							status: props.embed.tournamentStatus,
						})}
						icon={<Trophy />}
					>
						{t("common:chat.link.tournament")}
					</FooterLink>
				</>
			}
		/>
	);
}

function TournamentMatchEmbed(props: {
	embed: EmbedOf<"tournamentMatch">;
	path: string;
}) {
	const { t } = useTranslation(["common"]);

	return (
		<Embed
			header={
				<EmbedHeader
					image={<Avatar url={props.embed.logoUrl} size="xxsm" />}
					title={
						<TitleLink to={props.path}>{props.embed.tournamentName}</TitleLink>
					}
					subtitle={[props.embed.roundName, props.embed.bracketName]
						.filter(Boolean)
						.join(" · ")}
				/>
			}
			body={
				<ul class={styles.scoreboard}>
					<For each={props.embed.teams} keyed={false}>
						{(team) => (
							<li
								class={[
									styles.scoreboardRow,
									{ [styles.winner]: team().isWinner },
								]}
							>
								<Avatar
									url={team().logoUrl}
									identiconInput={team().name}
									size="xxxsm"
								/>
								<span class={styles.truncate}>{team().name}</span>
								<span class={styles.score}>{team().score}</span>
							</li>
						)}
					</For>
				</ul>
			}
			footer={
				<>
					<span class={styles.footerStatus}>
						{statusText(t, props.embed.status)}
					</span>
					<FooterLink to={props.path} icon={<Swords />}>
						{t("common:chat.embed.openMatch")}
					</FooterLink>
				</>
			}
		/>
	);
}

function TeamEmbed(props: { embed: EmbedOf<"team">; path: string }) {
	const { t } = useTranslation(["common"]);

	return (
		<Embed
			header={
				<EmbedHeader
					image={
						<Avatar
							url={props.embed.avatarUrl}
							identiconInput={props.embed.name}
							size="xxsm"
						/>
					}
					title={<TitleLink to={props.path}>{props.embed.name}</TitleLink>}
					subtitle={t("common:chat.embed.membersCount", {
						count: props.embed.members.length,
					})}
				/>
			}
			body={
				props.embed.members.length > 0 ? (
					<Members members={props.embed.members} />
				) : null
			}
			footer={
				<FooterLink to={props.path} icon={<ArrowUpRight />}>
					{t("common:chat.embed.viewTeam")}
				</FooterLink>
			}
		/>
	);
}

function BuildEmbed(props: {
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
							src={`${mainWeaponImageUrl(props.target.weaponId)}.avif`}
							alt=""
							width={32}
							height={32}
						/>
					}
					title={
						<TitleLink to={props.path}>
							{t(`weapons:MAIN_${props.target.weaponId}`)}
						</TitleLink>
					}
				/>
			}
			body={
				<div class={styles.abilities}>
					<For each={props.target.build} keyed={false}>
						{(gear) => (
							<div class={styles.gear}>
								<For each={gear()} keyed={false}>
									{(ability, abilityIdx) => {
										const abilityName = () => {
											const current = ability();
											return current === "UNKNOWN"
												? undefined
												: t(`game-misc:ABILITY_${current}`);
										};

										return (
											<img
												src={`${abilityImageUrl(ability())}.avif`}
												alt={abilityName() ?? ""}
												title={abilityName()}
												class={
													abilityIdx === 0
														? styles.mainAbility
														: styles.subAbility
												}
											/>
										);
									}}
								</For>
							</div>
						)}
					</For>
				</div>
			}
			footer={
				<FooterLink to={props.path} icon={<Calculator />}>
					{t("common:chat.embed.openInAnalyzer")}
				</FooterLink>
			}
		/>
	);
}

function TournamentBracketEmbed(props: {
	embed: EmbedOf<"tournamentBracket">;
	path: string;
}) {
	const { t } = useTranslation(["common", "forms"]);
	const progress = () =>
		props.embed.setsTotal > 0
			? (props.embed.setsDone / props.embed.setsTotal) * 100
			: 0;
	const setsPlayed = () =>
		t("common:chat.embed.setsPlayed", {
			done: props.embed.setsDone,
			total: props.embed.setsTotal,
		});

	return (
		<Embed
			header={
				<EmbedHeader
					image={<Avatar url={props.embed.logoUrl} size="xxsm" />}
					title={
						<TitleLink to={props.path}>{props.embed.bracketName}</TitleLink>
					}
					subtitle={`${props.embed.tournamentName} · ${t(`forms:options.format.${props.embed.bracketType}`)}`}
				/>
			}
			body={
				props.embed.status === "UPCOMING" ? null : (
					<div class={styles.progress}>
						<div
							class={styles.progressBar}
							role="progressbar"
							aria-valuemin={0}
							aria-valuemax={props.embed.setsTotal}
							aria-valuenow={props.embed.setsDone}
							aria-label={setsPlayed()}
						>
							<div
								class={styles.progressFill}
								style={{ width: `${progress()}%` }}
							/>
						</div>
						<span class={styles.progressText}>{setsPlayed()}</span>
					</div>
				)
			}
			footer={
				<>
					<span class={styles.footerStatus}>
						{statusText(t, props.embed.status)}
					</span>
					<FooterLink to={props.path} icon={<Network />}>
						{t("common:chat.embed.openBracket")}
					</FooterLink>
				</>
			}
		/>
	);
}

function UserSeasonsEmbed(props: {
	embed: EmbedOf<"userSeasons">;
	path: string;
}) {
	const { t } = useTranslation(["common"]);

	return (
		<Embed
			header={
				<EmbedHeader
					image={<Avatar user={props.embed.user} size="xxsm" />}
					title={
						<TitleLink to={props.path}>{props.embed.user.username}</TitleLink>
					}
					subtitle={
						props.embed.season !== null
							? t("common:chat.embed.season", { season: props.embed.season })
							: t("common:chat.embed.noSeasons")
					}
				/>
			}
			body={
				props.embed.season === null ? null : props.embed.rank ? (
					<div class={styles.rank}>
						<TierImage tier={props.embed.rank.tier} width={40} />
						<span class={styles.rankText}>
							<span class={styles.rankTier}>
								{props.embed.rank.tier.name}
								{props.embed.rank.tier.isPlus ? "+" : ""}
							</span>
							<span class={styles.subtitle}>
								{[
									t("common:chat.embed.sp", { sp: props.embed.rank.sp }),
									props.embed.rank.leaderboardPlacement
										? t("common:chat.embed.leaderboardPlacement", {
												placement: props.embed.rank.leaderboardPlacement,
											})
										: null,
								]
									.filter(Boolean)
									.join(" · ")}
							</span>
						</span>
					</div>
				) : (
					<p class={styles.muted}>{t("common:chat.embed.notRankedYet")}</p>
				)
			}
			footer={
				<FooterLink to={props.path} icon={<ArrowUpRight />}>
					{t("common:chat.embed.seasons")}
				</FooterLink>
			}
		/>
	);
}

function UserResultsEmbed(props: {
	embed: EmbedOf<"userResults">;
	path: string;
}) {
	const { t } = useTranslation(["common"]);

	return (
		<Embed
			header={
				<EmbedHeader
					image={<Avatar user={props.embed.user} size="xxsm" />}
					title={
						<TitleLink to={props.path}>{props.embed.user.username}</TitleLink>
					}
					subtitle={t("common:chat.embed.latestResults")}
				/>
			}
			body={
				props.embed.results.length > 0 ? (
					<ul class={styles.results}>
						<For each={props.embed.results} keyed={false}>
							{(result) => (
								<li class={styles.result}>
									<span class={styles.resultPlacement}>
										<Placement placement={result().placement} size={18} />
									</span>
									<span class={styles.truncate}>{result().eventName}</span>
									<LocaleTime
										date={result().startsAt}
										options={DATE_OPTIONS}
										inline
										class={styles.resultDate}
									/>
								</li>
							)}
						</For>
					</ul>
				) : (
					<p class={styles.muted}>{t("common:chat.embed.noResults")}</p>
				)
			}
			footer={
				<FooterLink to={props.path} icon={<ArrowUpRight />}>
					{t("common:chat.embed.allResults")}
				</FooterLink>
			}
		/>
	);
}

function OrganizationEmbed(props: {
	embed: EmbedOf<"organization">;
	path: string;
}) {
	const { t } = useTranslation(["common"]);

	return (
		<Embed
			header={
				<EmbedHeader
					image={
						<Avatar
							url={props.embed.avatarUrl}
							identiconInput={props.embed.name}
							size="xxsm"
						/>
					}
					title={<TitleLink to={props.path}>{props.embed.name}</TitleLink>}
					subtitle={t("common:chat.link.organization")}
				/>
			}
			body={
				<Show when={props.embed.nextEvent}>
					{(nextEvent) => (
						<a href={nextEventPage(nextEvent())} class={styles.nextEvent}>
							<Avatar url={nextEvent().logoUrl} size="xxxsm" />
							<span class={styles.headerText}>
								<span class={styles.truncate}>{nextEvent().name}</span>
								<span class={styles.subtitle}>
									{t("common:chat.embed.nextEvent")}{" "}
									<LocaleTime
										date={nextEvent().startsAt}
										options={DATE_TIME_OPTIONS}
										inline
									/>
								</span>
							</span>
						</a>
					)}
				</Show>
			}
			footer={
				<FooterLink to={props.path} icon={<ArrowUpRight />}>
					{t("common:chat.embed.viewOrganization")}
				</FooterLink>
			}
		/>
	);
}

function nextEventPage(
	nextEvent: NonNullable<EmbedOf<"organization">["nextEvent"]>,
) {
	return nextEvent.tournamentId
		? tournamentLandingPage({
				tournamentId: nextEvent.tournamentId,
				status: nextEvent.tournamentStatus,
			})
		: calendarEventPage(nextEvent.eventId);
}

function SendouQMatchEmbed(props: {
	embed: EmbedOf<"sendouqMatch">;
	path: string;
}) {
	const { t } = useTranslation(["common"]);

	return (
		<Embed
			header={
				<EmbedHeader
					image={<NavIcon name="sendouq" />}
					title={
						<TitleLink to={props.path}>
							{t("common:chat.embed.sendouqMatch", { id: props.embed.matchId })}
						</TitleLink>
					}
					subtitle={
						<LocaleTime
							date={props.embed.createdAt}
							options={DATE_TIME_OPTIONS}
							inline
						/>
					}
				/>
			}
			body={
				<ul class={styles.scoreboard}>
					<For each={props.embed.groups} keyed={false}>
						{(group) => (
							<li
								class={[
									styles.scoreboardRow,
									{ [styles.winner]: group().isWinner },
								]}
							>
								<AvatarStack users={group().members} />
								<span class={styles.truncate}>
									{group().teamName ??
										group()
											.members.map((member) => member.username)
											.join(", ")}
								</span>
								<span class={styles.score}>{group().score}</span>
							</li>
						)}
					</For>
				</ul>
			}
			footer={
				<>
					<span class={styles.footerStatus}>
						{props.embed.status === "ONGOING"
							? t("common:chat.embed.inProgress")
							: props.embed.status === "REPORTED"
								? t("common:chat.embed.awaitingConfirmation")
								: props.embed.status === "CONFIRMED"
									? t("common:chat.embed.finished")
									: t("common:chat.embed.canceled")}
					</span>
					<FooterLink to={props.path} icon={<Swords />}>
						{t("common:chat.embed.openMatch")}
					</FooterLink>
				</>
			}
		/>
	);
}

function ScrimEmbed(props: { embed: EmbedOf<"scrim">; path: string }) {
	const { t } = useTranslation(["common"]);

	return (
		<Embed
			header={
				<EmbedHeader
					image={<NavIcon name="scrims" />}
					title={
						<TitleLink to={props.path}>
							{t("common:chat.embed.versus", {
								one: props.embed.sides[0].name,
								two: props.embed.sides[1].name,
							})}
						</TitleLink>
					}
					subtitle={
						<LocaleTime
							date={props.embed.startsAt}
							options={DATE_TIME_OPTIONS}
							inline
						/>
					}
				/>
			}
			body={
				<ul class={styles.scoreboard}>
					<For each={props.embed.sides} keyed={false}>
						{(side) => (
							<li class={styles.scoreboardRow}>
								{side().avatarUrl ? (
									<Avatar url={side().avatarUrl} size="xxxsm" />
								) : (
									<AvatarStack users={side().members} />
								)}
								<span class={styles.truncate}>
									{side()
										.members.map((member) => member.username)
										.join(", ")}
								</span>
								<span />
							</li>
						)}
					</For>
				</ul>
			}
			footer={
				<>
					<span class={styles.footerStatus}>
						{props.embed.status === "BOOKED"
							? t("common:chat.embed.booked")
							: props.embed.status === "PLAYED"
								? t("common:chat.embed.played")
								: t("common:chat.embed.canceled")}
					</span>
					<FooterLink to={props.path} icon={<ArrowUpRight />}>
						{t("common:chat.embed.openScrim")}
					</FooterLink>
				</>
			}
		/>
	);
}

function LobbyEmbed(props: { embed: EmbedOf<"lobby">; path: string }) {
	const { t } = useTranslation(["common", "forms"]);

	return (
		<Embed
			header={
				<EmbedHeader
					image={<NavIcon name="lobbies" />}
					title={<TitleLink to={props.path}>{props.embed.name}</TitleLink>}
					subtitle={`${t(`forms:options.lobbyLabel.${props.embed.label}`)} · ${props.embed.hostUsername}`}
				/>
			}
			body={
				<div class={styles.lobby}>
					<span class={styles.modes}>
						<For each={props.embed.modes}>
							{(mode) => <ModeImage mode={mode} size={20} />}
						</For>
					</span>
					<span class={styles.lobbyDetail}>
						{t("common:chat.embed.players", {
							current: props.embed.playerCount,
							max: props.embed.roomSize,
						})}
					</span>
					<LocaleTime
						date={props.embed.startsAt}
						options={DATE_TIME_OPTIONS}
						inline
						class={styles.lobbyDetail}
					/>
				</div>
			}
			footer={
				<>
					<span class={styles.footerStatus}>
						{statusText(t, props.embed.status)}
					</span>
					<FooterLink to={props.path} icon={<ArrowUpRight />}>
						{t("common:chat.embed.openLobby")}
					</FooterLink>
				</>
			}
		/>
	);
}

function ArticleEmbed(props: { embed: EmbedOf<"article">; path: string }) {
	const { t } = useTranslation(["common"]);

	return (
		<Embed
			header={
				<EmbedHeader
					image={<NavIcon name="articles" />}
					title={<TitleLink to={props.path}>{props.embed.title}</TitleLink>}
					subtitle={
						<>
							{props.embed.authors.join(", ")} ·{" "}
							<LocaleTime
								date={new Date(props.embed.date)}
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
						to={props.path}
						src={articlePreviewUrl(props.embed.slug)}
					/>
					{props.embed.description ? (
						<p class={[styles.bio, styles.flushText]}>
							{props.embed.description}
						</p>
					) : null}
				</>
			}
			footer={
				<FooterLink to={props.path} icon={<BookOpen />}>
					{t("common:chat.embed.readArticle")}
				</FooterLink>
			}
		/>
	);
}

function VodEmbed(props: { embed: EmbedOf<"vod">; path: string }) {
	const { t } = useTranslation(["common"]);
	const povName = () =>
		typeof props.embed.pov === "string"
			? props.embed.pov
			: props.embed.pov?.username;

	return (
		<Embed
			header={
				<EmbedHeader
					image={<NavIcon name="vods" />}
					title={<TitleLink to={props.path}>{props.embed.title}</TitleLink>}
					subtitle={
						<>
							{povName() ? `${povName()} · ` : null}
							<LocaleTime
								date={props.embed.publishedAt}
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
						to={props.path}
						src={youtubeThumbnailUrl(props.embed.youtubeId, "mqdefault")}
					/>
					{props.embed.weapons.length > 0 ? (
						<div class={styles.weapons}>
							<For each={props.embed.weapons.slice(0, MAX_WEAPONS_SHOWN)}>
								{(weaponId) => (
									<WeaponImage
										weaponSplId={weaponId}
										variant="build"
										size={24}
									/>
								)}
							</For>
							{props.embed.weapons.length > MAX_WEAPONS_SHOWN ? (
								<span class={styles.moreWeapons}>
									+{props.embed.weapons.length - MAX_WEAPONS_SHOWN}
								</span>
							) : null}
						</div>
					) : null}
				</>
			}
			footer={
				<FooterLink to={props.path} icon={<Play />}>
					{t("common:chat.embed.watchVod")}
				</FooterLink>
			}
		/>
	);
}

function BadgeEmbed(props: { embed: EmbedOf<"badge">; path: string }) {
	const { t } = useTranslation(["common"]);

	return (
		<Embed
			header={
				<EmbedHeader
					image={<Badge badge={props.embed} size={32} isAnimated={false} />}
					title={
						<TitleLink to={props.path}>{props.embed.displayName}</TitleLink>
					}
					subtitle={[
						t("common:chat.embed.ownersCount", {
							count: props.embed.ownerCount,
						}),
						props.embed.author
							? t("common:chat.embed.madeBy", {
									username: props.embed.author.username,
								})
							: null,
					]
						.filter(Boolean)
						.join(" · ")}
				/>
			}
			body={
				<div class={styles.showcase}>
					<Badge badge={props.embed} size={80} isAnimated />
				</div>
			}
			footer={
				<FooterLink to={props.path} icon={<ArrowUpRight />}>
					{t("common:chat.embed.viewBadge")}
				</FooterLink>
			}
		/>
	);
}

function TrophyEmbed(props: { embed: EmbedOf<"trophy">; path: string }) {
	const { t } = useTranslation(["common"]);

	return (
		<Embed
			header={
				<EmbedHeader
					image={<NavIcon name="trophies" />}
					title={<TitleLink to={props.path}>{props.embed.name}</TitleLink>}
					subtitle={[
						props.embed.organizationName,
						t("common:chat.embed.ownersCount", {
							count: props.embed.ownerCount,
						}),
					]
						.filter(Boolean)
						.join(" · ")}
				/>
			}
			body={
				<div class={[styles.showcase, styles.trophy]}>
					<Loading fallback={null}>
						<LazyTrophy
							model={props.embed.model}
							code={props.embed.code}
							liveOnInteract
						/>
					</Loading>
				</div>
			}
			footer={
				<FooterLink to={props.path} icon={<Trophy />}>
					{t("common:chat.embed.viewTrophy")}
				</FooterLink>
			}
		/>
	);
}

/** A cover image leading to the page, left out when it fails to load (not every article has one). */
function CoverImage(props: { to: string; src: string }) {
	const [failed, setFailed] = createSignal(false);
	let image: HTMLImageElement | undefined;

	// an image failing before hydration fires its error before the listener is attached
	onSettled(() => {
		if (image?.complete && image.naturalWidth === 0) setFailed(true);
	});

	return (
		<Show when={!failed()}>
			{/* biome-ignore lint/a11y/noAriaHiddenOnFocusable: a duplicate of the card's links kept out of the tab order, as in React */}
			{/* biome-ignore lint/a11y/useAnchorContent: the cover image is its content */}
			<a
				href={props.to}
				tabindex={-1}
				aria-hidden="true"
				class={styles.coverLink}
			>
				<img
					ref={image}
					src={props.src}
					alt=""
					class={styles.cover}
					loading="lazy"
					onError={() => setFailed(true)}
				/>
			</a>
		</Show>
	);
}

function NavIcon(props: { name: NavIconName }) {
	return (
		<img src={`${navIconUrl(props.name)}.avif`} alt="" width={32} height={32} />
	);
}

function AvatarStack(props: { users: CommonUser[] }) {
	return (
		<span class={styles.avatarStack}>
			<For each={props.users.slice(0, 4)}>
				{(user) => <Avatar user={user} size="xxxsm" />}
			</For>
		</span>
	);
}

function Members(props: { members: CommonUser[] }) {
	const { t } = useTranslation(["common"]);
	const shown = () => props.members.slice(0, MAX_MEMBERS_SHOWN);
	const hiddenCount = () => props.members.length - shown().length;

	return (
		<ul class={styles.members}>
			<For each={shown()}>
				{(member) => (
					<li class={styles.member}>
						<Avatar user={member} size="xxxsm" />
						<span class={styles.truncate}>{member.username}</span>
					</li>
				)}
			</For>
			{hiddenCount() > 0 ? (
				<li class={styles.moreMembers}>
					{t("common:chat.embed.moreMembers", { count: hiddenCount() })}
				</li>
			) : null}
		</ul>
	);
}

/** A card of up to three sections, each optional, split by dividers: a summary, rich content and links/actions. */
function Embed(props: {
	header?: JSX.Element;
	body?: JSX.Element;
	/** The body's content runs to the card's edges, e.g. a cover image. */
	flushBody?: boolean;
	footer?: JSX.Element;
}) {
	const header = children(() => props.header);
	const body = children(() => props.body);
	const footer = children(() => props.footer);

	return (
		<div class={styles.embed}>
			{header() ? <div class={styles.header}>{header()}</div> : null}
			{body() ? (
				<div class={[styles.body, { [styles.bodyFlush]: props.flushBody }]}>
					{body()}
				</div>
			) : null}
			{footer() ? <div class={styles.footer}>{footer()}</div> : null}
		</div>
	);
}

function EmbedHeader(props: {
	image: JSX.Element;
	title: JSX.Element;
	subtitle?: JSX.Element;
}) {
	const subtitle = children(() => props.subtitle);

	return (
		<>
			<span class={styles.image}>{props.image}</span>
			<span class={styles.headerText}>
				<span class={styles.title}>{props.title}</span>
				{subtitle() ? <span class={styles.subtitle}>{subtitle()}</span> : null}
			</span>
		</>
	);
}

function TitleLink(props: { to: string; children: JSX.Element }) {
	return (
		<a href={props.to} class={styles.titleLink}>
			{props.children}
		</a>
	);
}

function FooterLink(props: {
	to: string;
	/** A Lucide icon, `aria-hidden` by default as React's cloned in. */
	icon: JSX.Element;
	children: JSX.Element;
}) {
	return (
		<a href={props.to} class={styles.footerAction}>
			{props.icon}
			{props.children}
		</a>
	);
}

function EmbedSkeleton(props: { target: LinkEmbeds.RemoteTarget }) {
	return (
		<div class={[styles.embed, styles.skeleton]} aria-hidden="true">
			<div class={styles.header}>
				<span class={styles.image} />
				<span class={styles.headerText}>
					<span class={styles.title} />
					<span class={styles.subtitle} />
				</span>
			</div>
			{props.target.type === "tournamentMatch" ? (
				<div class={styles.body}>
					<ul class={styles.scoreboard}>
						<li class={styles.scoreboardRow} />
						<li class={styles.scoreboardRow} />
					</ul>
				</div>
			) : null}
			<div class={styles.footer}>
				<span class={styles.footerAction} />
			</div>
		</div>
	);
}

function statusText(
	t: TFunction<["common"]>,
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
function useLinkEmbed(
	target: Accessor<LinkEmbeds.RemoteTarget>,
): Accessor<LinkEmbedData | null | undefined> {
	const path = createMemo(() => LinkEmbeds.canonicalPath(target()));
	const [loaded, setLoaded] = createSignal<{
		path: string;
		embed: LinkEmbedData | null;
	} | null>(null);

	createEffect(path, (currentPath) => {
		let isCurrent = true;
		void requestLinkEmbed(currentPath).then((embed) => {
			if (isCurrent && embed !== undefined) {
				setLoaded({ path: currentPath, embed });
			}
		});

		return () => {
			isCurrent = false;
		};
	});

	return () => {
		const current = loaded();
		return current?.path === path()
			? current.embed
			: recentEmbeds.get(path())?.embed;
	};
}

/** Loads the card data of the path unless it was loaded (or asked for) within {@link RECENT_EMBED_FRESH_MS}, `undefined` when loading failed. */
function requestLinkEmbed(path: string) {
	const recent = recentEmbeds.get(path);
	if (recent && Date.now() - recent.requestedAt < RECENT_EMBED_FRESH_MS) {
		return recent.request;
	}

	const entry: RecentEmbed = {
		requestedAt: Date.now(),
		embed: recent?.embed,
		request: chatQueries.linkEmbed(path).then(
			(embed) => {
				entry.embed = embed;
				return embed;
			},
			(error) => {
				logger.warn("Loading a link embed failed", error);
				recentEmbeds.delete(path);
				return undefined;
			},
		),
	};
	recentEmbeds.set(path, entry);

	return entry.request;
}
