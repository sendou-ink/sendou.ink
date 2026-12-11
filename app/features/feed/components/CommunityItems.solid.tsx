// twin-of: CommunityItems.tsx@12e286b7c740
import { Show } from "solid-js";
import { Avatar } from "~/components/Avatar";
import { Image, ModeImage, StageImage } from "~/components/Image";
import { LocaleTime } from "~/components/LocaleTime";
import {
	InstallAction,
	usePromptInstallState,
} from "~/features/front-page/components/PWAInstallBanner";
import { plusSuggestionPage } from "~/features/plus-suggestions/plus-suggestions-urls";
import { articlePage, navIconUrl } from "~/utils/urls";
import type { FeedItem } from "../core/FeedItems.server";
import { FEED_ROTATION_MAX_LISTED, type FeedRelation } from "../feed-constants";
import styles from "./CommunityItems.module.css";
import type { FeedItemContent } from "./FeedItemCard";
import {
	DateBlock,
	DayTime,
	groupedNumber,
	LogoAvatar,
	NavIconAvatar,
	ordinalPlacement,
	SiteLogoAvatar,
	TournamentRow,
	UserName,
	UserStack,
} from "./FeedParts";
import partsStyles from "./FeedParts.module.css";

export function communityItemContent(
	item: FeedItem,
	_now: () => number,
): FeedItemContent | null {
	switch (item.type) {
		case "FRIEND_NEW": {
			const { data } = item;
			return {
				avatar: <Avatar user={data.actor} size="xs" />,
				line: (
					<>
						<UserName user={data.actor} /> and <UserName user={data.other} />{" "}
						are now friends
					</>
				),
				body: <UserStack users={[data.actor, data.other]} />,
			};
		}
		case "FRIEND_SUGGEST": {
			const { data } = item;
			const setCount = data.setWins + data.setLosses;
			return {
				avatar: <Avatar user={data.actor} size="xs" />,
				line: (
					<>
						You've played <b>{setCount} sets</b> with{" "}
						<UserName user={data.actor} />
					</>
				),
				body: (
					<div class={[partsStyles.inset, partsStyles.rowNoWrap]}>
						<Avatar user={data.actor} size="sm" />
						<div>
							<div class="font-semi-bold">{data.actor.username}</div>
							<div class="text-xs text-lighter">
								{data.setWins}–{data.setLosses} as teammates · not friends yet
							</div>
						</div>
					</div>
				),
				action: { type: "SEND_FRIEND_REQUEST", userId: data.actor.id },
			};
		}
		case "PLUS_RESULTS": {
			const { data } = item;
			return {
				avatar: <LogoAvatar url={null} name="Plus Server" />,
				line: (
					<>
						{data.rows.length === 1 ? (
							<>
								<UserName user={data.rows[0].user} /> made it to{" "}
								<b>+{data.rows[0].tier}</b>
							</>
						) : (
							<>
								<b>
									{data.rows.length} {plusResultsPeopleText(data.rows)}
								</b>{" "}
								made it to a new Plus Server tier
							</>
						)}
					</>
				),
				body: (
					<div class={partsStyles.row}>
						{data.rows.map((row) => (
							<span class={[partsStyles.inset, partsStyles.rowNoWrap]}>
								<Avatar user={row.user} size="xxs" />
								<UserName user={row.user} />
								<span class={styles.plusTier}>
									<Image
										path={navIconUrl("plus")}
										alt="Plus Server"
										size={14}
									/>
									{row.tier}
								</span>
							</span>
						))}
					</div>
				),
			};
		}
		case "PLUS_SUGGESTION": {
			const { data } = item;
			const moreCount = data.count - data.rows.length;
			return {
				avatar: <NavIconAvatar navIcon="plus" />,
				line: (
					<>
						{data.count === 1 ? (
							<UserName user={data.rows[0].user} />
						) : (
							<b>{data.count} players</b>
						)}{" "}
						{data.count === 1 ? "was" : "were"} suggested to{" "}
						<a href={plusSuggestionPage({ tier: data.tier })} class="font-bold">
							+{data.tier}
						</a>
					</>
				),
				body: (
					<>
						<div class={partsStyles.list}>
							{data.rows.map((row) => (
								<div class={partsStyles.digestRow}>
									<Avatar user={row.user} size="xxs" />
									<div class={partsStyles.grow}>
										<UserName user={row.user} />
										<div class={[partsStyles.ellipsis, "text-xs text-lighter"]}>
											{row.text}
										</div>
									</div>
								</div>
							))}
						</div>
						{moreCount > 0 ? (
							<div class="text-xs text-lighter">
								+{moreCount} more suggested
							</div>
						) : null}
					</>
				),
				href: plusSuggestionPage({ tier: data.tier }),
			};
		}
		case "ARTICLE_NEW": {
			const { data } = item;
			return {
				avatar: <NavIconAvatar navIcon="articles" />,
				line: (
					<>
						New article:{" "}
						<a href={articlePage(data.slug)} class="font-bold">
							{data.title}
						</a>
					</>
				),
				body: (
					<div class="text-xs text-lighter">by {data.authors.join(", ")}</div>
				),
			};
		}
		case "SITE_UPDATE": {
			const { data } = item;
			return {
				avatar: <SiteLogoAvatar />,
				line: (
					<>
						<b>sendou.ink</b> update
					</>
				),
				body: (
					<div class="stack sm">
						{data.entries.map((entry) => (
							<div class={partsStyles.inset}>
								<div class={partsStyles.rowNoWrap}>
									{entry.navItems?.[0] ? (
										<Image
											path={navIconUrl(entry.navItems[0])}
											alt=""
											size={22}
											containerClassName={partsStyles.noShrink}
										/>
									) : null}
									<span class="font-semi-bold">
										{entry.headline.replaceAll("**", "")}
									</span>
								</div>
								{entry.bullets && entry.bullets.length > 0 ? (
									<ul class="text-xs text-lighter">
										{entry.bullets.slice(0, 3).map((bullet) => (
											<li>{bullet.replaceAll("**", "")}</li>
										))}
									</ul>
								) : null}
							</div>
						))}
					</div>
				),
			};
		}
		case "ROTATION": {
			const { data } = item;
			return {
				avatar: <ModeImage mode={data.rotations[0].mode} size={36} />,
				line: (
					<>
						<b>
							{data.rotations.length} upcoming rotation
							{data.rotations.length === 1 ? "" : "s"}
						</b>{" "}
						in your usual hours with maps from your pool
					</>
				),
				body: (
					<>
						<div class={partsStyles.list}>
							{data.rotations
								.slice(0, FEED_ROTATION_MAX_LISTED)
								.map((rotation) => (
									<div class={styles.rotationRow}>
										<div class="whitespace-nowrap">
											<div class="text-sm font-semi-bold">
												<LocaleTime
													inline
													date={rotation.startsAt}
													options={{
														weekday: "short",
														hour: "numeric",
														minute: "2-digit",
													}}
												/>
											</div>
											<div
												class={[partsStyles.rowNoWrap, "text-xs text-lighter"]}
											>
												<ModeImage
													mode={rotation.mode}
													size={16}
													containerClassName={partsStyles.noShrink}
												/>
												{rotationTypeLabel(rotation.type)}
											</div>
										</div>
										<div class={styles.rotationStages}>
											{rotation.stageIds.map((stageId) => (
												<StageImage
													stageId={stageId}
													width={96}
													class={
														rotation.matchingStageIds.includes(stageId)
															? styles.rotationStage
															: `${styles.rotationStage} ${styles.rotationStageOff}`
													}
												/>
											))}
										</div>
									</div>
								))}
						</div>
						{data.rotations.length > FEED_ROTATION_MAX_LISTED ? (
							<div class="text-xs text-lighter">
								+{data.rotations.length - FEED_ROTATION_MAX_LISTED} more later
							</div>
						) : null}
					</>
				),
			};
		}
		case "MEMORY": {
			const { data } = item;
			return {
				avatar: <LogoAvatar url={null} name="Memories" />,
				line: (
					<>
						<b>{data.yearsAgo} years ago</b> you played your first sendou.ink
						tournament
					</>
				),
				body: (
					<>
						<div class={[partsStyles.inset, partsStyles.rowNoWrap]}>
							<TournamentRow tournament={data.tournament} />
							<span class={partsStyles.placing}>
								{ordinalPlacement(data.placement)}
								<span class="text-xs text-lighter">
									/{data.participantCount}
								</span>
							</span>
						</div>
						<div class={[partsStyles.rowNoWrap, "text-xs text-lighter"]}>
							<UserStack users={data.team.members} />
							{data.team.name}
						</div>
					</>
				),
			};
		}
		case "CALENDAR_EVENT_NEW": {
			const { data } = item;
			return {
				avatar: <Avatar user={data.actor} size="xs" />,
				line: (
					<>
						<a href={`/calendar/${data.eventId}`} class="font-bold">
							{data.name}
						</a>{" "}
						was added to the calendar
					</>
				),
				body: (
					<div class={[partsStyles.inset, partsStyles.rowNoWrap]}>
						<DateBlock at={data.startsAt} />
						<div class={partsStyles.grow}>
							<div class="font-semi-bold">{data.name}</div>
							<div class="text-xs text-lighter">
								<DayTime at={data.startsAt} /> · by {data.actor.username}
							</div>
						</div>
						<div class={partsStyles.row}>
							{data.tags.map((tag) => (
								<span class={partsStyles.pill}>{tag}</span>
							))}
						</div>
					</div>
				),
			};
		}
		case "COMEBACK": {
			const { data } = item;
			return {
				avatar: <Avatar user={data.actor} size="xs" />,
				line: (
					<>
						<UserName user={data.actor} /> is back after{" "}
						<b>{breakText(data.breakDays)}</b> away
					</>
				),
				body: (
					<div class={partsStyles.inset}>
						{data.tournament ? (
							<TournamentRow tournament={data.tournament} />
						) : null}
						<div class="text-xs text-lighter">
							{[
								data.setCount > 0
									? `${data.setCount} SendouQ ${data.setCount === 1 ? "set" : "sets"}`
									: null,
								data.tournamentCount > 0
									? `${data.tournamentCount} ${data.tournamentCount === 1 ? "tournament" : "tournaments"}`
									: null,
							]
								.filter(Boolean)
								.join(" and ")}{" "}
							since coming back
						</div>
					</div>
				),
			};
		}
		case "FIRST_TIME": {
			const { data } = item;
			return {
				avatar: <Avatar user={data.actor} size="xs" />,
				line:
					data.source === "TOURNAMENT" ? (
						<>
							<UserName user={data.actor} /> played their{" "}
							<b>first tournament</b>
						</>
					) : (
						<>
							<UserName user={data.actor} /> played their{" "}
							<b>first SendouQ set</b>
						</>
					),
				body:
					data.source === "TOURNAMENT" ? (
						<div class={[partsStyles.inset, partsStyles.rowNoWrap]}>
							<TournamentRow tournament={data.tournament ?? undefined} />
							{data.placement !== null ? (
								<span class={partsStyles.placing}>
									{ordinalPlacement(data.placement)}
									<span class="text-xs text-lighter">
										/{data.participantCount}
									</span>
								</span>
							) : null}
						</div>
					) : (
						<div class={[partsStyles.inset, partsStyles.rowNoWrap]}>
							<span class={partsStyles.bigScore}>{data.setCount}</span>
							<span class="text-xs text-lighter">
								{data.setCount === 1 ? "set" : "sets"} played so far
							</span>
						</div>
					),
			};
		}
		case "ANNOUNCEMENT": {
			const { data } = item;
			return {
				avatar: <NavIconAvatar navIcon={data.navIcon} />,
				line: <b>{data.title}</b>,
				body: <div class="text-sm">{data.text}</div>,
				href: data.href,
			};
		}
		case "SITE_MILESTONE": {
			const { data } = item;
			const milestone = <b>{groupedNumber(data.milestone)}</b>;
			return {
				avatar: <SiteLogoAvatar />,
				line:
					data.total === "USERS" ? (
						<>sendou.ink now has {milestone} users</>
					) : data.total === "SQ_SETS" ? (
						<>{milestone} SendouQ sets have been played</>
					) : data.total === "TOURNAMENTS" ? (
						<>{milestone} tournaments have been hosted on sendou.ink</>
					) : (
						<>{milestone} art pieces have been shared on sendou.ink</>
					),
				body: (
					<div class={[partsStyles.hero, partsStyles.heroAccent]}>
						<div class={partsStyles.rowNoWrap}>
							<Image
								path={navIconUrl(SITE_MILESTONE_ICONS[data.total])}
								alt=""
								size={40}
							/>
							<span class={partsStyles.bigScore}>
								{groupedNumber(data.milestone)}
							</span>
						</div>
						<div class="text-xs text-lighter">Thanks for being here!</div>
					</div>
				),
			};
		}
		case "FEATURE_SPOTLIGHT": {
			const { data } = item;
			return {
				avatar: <NavIconAvatar navIcon={data.navIcon} />,
				line: (
					<>
						<b>Did you know?</b> {data.title}
					</>
				),
				body: <div class="text-sm">{data.text}</div>,
				href: data.href,
			};
		}
		case "INSTALL_APP": {
			return {
				avatar: <SiteLogoAvatar />,
				line: <b>Get the sendou.ink app</b>,
				body: <InstallAppBody />,
			};
		}
		default:
			return null;
	}
}

function rotationTypeLabel(type: "X" | "SERIES" | "OPEN") {
	if (type === "X") return "X Battle";

	return `Anarchy ${type === "SERIES" ? "Series" : "Open"}`;
}

const SITE_MILESTONE_ICONS = {
	USERS: "u",
	SQ_SETS: "sendouq",
	TOURNAMENTS: "medal",
	ART: "art",
} as const;

function plusResultsPeopleText(rows: Array<{ relation: FeedRelation }>) {
	const hasFriends = rows.some((row) => row.relation === "FRIEND");
	const hasTeammates = rows.some((row) => row.relation === "TEAMMATE");
	if (hasFriends && hasTeammates) return "friends and teammates";

	return hasTeammates ? "teammates" : "friends";
}

function breakText(days: number) {
	if (days < 60) return `${days} days`;

	const months = Math.round(days / 30);
	if (months < 18) return `${months} months`;

	return `${Math.round(days / 365)} years`;
}

function InstallAppBody() {
	const installState = usePromptInstallState();
	const promptableState = () => {
		const state = installState();
		return state === "hidden" ? null : state;
	};

	return (
		<div class={partsStyles.inset}>
			<div class="text-sm">
				Add sendou.ink to your home screen
				{installState() === "hidden" ? " from your browser's menu" : ""} for
				quick access.
			</div>
			<Show when={promptableState()}>
				{(state) => <InstallAction installState={state()} />}
			</Show>
		</div>
	);
}
