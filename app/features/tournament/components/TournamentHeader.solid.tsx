// twin-of: TournamentHeader.tsx@272793843a82
import { tz } from "@date-fns/tz";
import { isThisYear } from "date-fns";
import * as R from "remeda";
import { createEffect, createSignal, For, Show } from "solid-js";
import { ActionButton } from "~/components/ActionButton";
import { Avatar } from "~/components/Avatar";
import { LinkButton } from "~/components/elements/Button";
import { DiscordIcon } from "~/components/icons/Discord";
import { Bookmark, BookmarkCheck } from "~/components/icons/lucide";
import { LocaleTime } from "~/components/LocaleTime";
import { ShareUrlButton } from "~/components/ShareUrlButton";
import { TimePopover } from "~/components/TimePopover";
import { UserLink } from "~/components/UserLink";
import { useUser } from "~/features/auth/core/user";
import type { Tournament } from "~/features/tournament-bracket/core/Tournament";
import { tournamentOrganizationPage } from "~/features/tournament-organization/tournament-organization-urls";
import { useFetcher } from "~/glue/fetcher";
import { useUserIntlPreference } from "~/hooks/intl/useUserIntlPreference";
import { useVenueTimeFormat } from "~/hooks/intl/useVenueTimeFormat";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { databaseTimestampToDate } from "~/utils/dates";
import { SENDOU_INK_BASE_URL, tournamentPage } from "~/utils/urls";
import { saveTournamentSchema } from "../tournament-schemas";
import { tournamentNameParts } from "../tournament-utils";
import styles from "./TournamentHeader.module.css";

export function TournamentHeader(props: {
	tournament: Tournament;
	/** `null` when the tournament has no estimate. */
	estimatedEndsAt: number | null;
}) {
	const nameParts = () => tournamentNameParts(props.tournament);

	const startTimes = () =>
		R.uniqueBy(
			[
				props.tournament.ctx.startsAt,
				...props.tournament.ctx.settings.bracketProgression
					.filter((b) => b.startTime)
					.map((b) => databaseTimestampToDate(b.startTime!)),
			],
			(date) => date.getTime(),
		);

	return (
		<header class={styles.header}>
			<div class={styles.identity}>
				<img
					src={props.tournament.ctx.logoUrl}
					alt=""
					class={styles.logo}
					width={125}
					height={125}
				/>
				<div class={styles.titleBlock}>
					<div class={styles.nameBlock}>
						<h1 class={styles.name}>{nameParts().name}</h1>
						{nameParts().subtext ? (
							<div class={styles.subtext}>{nameParts().subtext}</div>
						) : null}
					</div>
					<OrganizerLink tournament={props.tournament} />
				</div>
			</div>
			<div class={styles.dates}>
				<For each={startTimes()} keyed={(date) => date.getTime()}>
					{(date) => (
						<StartTime
							date={date()}
							estimatedEndsAt={props.estimatedEndsAt}
							venueTimezone={props.tournament.venue?.timezone ?? null}
						/>
					)}
				</For>
			</div>
		</header>
	);
}

function StartTime(props: {
	date: Date;
	estimatedEndsAt: number | null;
	venueTimezone: string | null;
}) {
	const { timeZone } = useUserIntlPreference();
	const options = (): Intl.DateTimeFormatOptions => {
		const zone = timeZone();

		return {
			weekday: "long",
			day: "numeric",
			month: "long",
			year: isThisYear(props.date, { in: zone ? tz(zone) : undefined })
				? undefined
				: "numeric",
			hour: "numeric",
			minute: "numeric",
		};
	};
	const { format } = useVenueTimeFormat(options, () => props.venueTimezone);
	const viewerTime = () =>
		props.venueTimezone ? format(props.date).viewer : null;

	return (
		<div>
			<div class={styles.date}>
				<TimePopover
					date={props.date}
					options={options()}
					venueTimezone={props.venueTimezone}
				/>
				{props.estimatedEndsAt ? (
					<span class={styles.estimatedEnd}>
						~
						<LocaleTime
							date={props.estimatedEndsAt}
							options={{
								hour: "numeric",
								minute: "numeric",
								timeZone: props.venueTimezone ?? undefined,
							}}
							data-testid="estimated-end"
							inline
						/>
					</span>
				) : null}
			</div>
			{viewerTime() ? (
				<div class={styles.viewerTime}>{viewerTime()}</div>
			) : null}
		</div>
	);
}

export function TournamentHeaderActions(props: {
	tournament: Tournament;
	isSaved: boolean;
}) {
	return (
		<div class={styles.actions}>
			<SaveTournamentButton
				tournament={props.tournament}
				isSaved={props.isSaved}
			/>
			{props.tournament.ctx.discordUrl ? (
				<LinkButton
					to={props.tournament.ctx.discordUrl}
					variant="outlined"
					size="small"
					shape="circle"
					isExternal
					icon={<DiscordIcon />}
					aria-label="Discord"
				/>
			) : null}
			<ShareUrlButton
				url={`${SENDOU_INK_BASE_URL}${tournamentPage(props.tournament.ctx.id)}`}
			/>
		</div>
	);
}

function SaveTournamentButton(props: {
	tournament: Tournament;
	isSaved: boolean;
}) {
	const { t } = useTranslation(["common"]);
	const user = useUser();
	const fetcher = useFetcher();
	const [pendingAction, setPendingAction] = createSignal<
		"SAVE_TOURNAMENT" | "UNSAVE_TOURNAMENT" | null
	>(null);
	createEffect(
		() => fetcher.state(),
		(state) => {
			if (state === "idle") setPendingAction(null);
		},
	);

	const isVisible = () =>
		Boolean(user()) &&
		!props.tournament.hasStarted &&
		!props.tournament.teamMemberOfByUser(user());

	const displayedSaved = () => {
		const pending = pendingAction();
		return pending === "SAVE_TOURNAMENT"
			? true
			: pending === "UNSAVE_TOURNAMENT"
				? false
				: props.isSaved;
	};

	return (
		<Show when={isVisible()}>
			<ActionButton
				schema={saveTournamentSchema}
				action={displayedSaved() ? "UNSAVE_TOURNAMENT" : "SAVE_TOURNAMENT"}
				fetcher={fetcher}
				variant="outlined"
				size="small"
				shape="circle"
				icon={displayedSaved() ? <BookmarkCheck /> : <Bookmark />}
				aria-label={
					displayedSaved()
						? t("common:actions.unsave")
						: t("common:actions.save")
				}
				onClick={() =>
					setPendingAction(
						displayedSaved() ? "UNSAVE_TOURNAMENT" : "SAVE_TOURNAMENT",
					)
				}
			/>
		</Show>
	);
}

function OrganizerLink(props: { tournament: Tournament }) {
	return (
		<Show
			when={props.tournament.ctx.organization}
			fallback={
				<UserLink
					user={props.tournament.ctx.author}
					class={styles.organizerUser}
				>
					<span class="truncate">{props.tournament.ctx.author.username}</span>
				</UserLink>
			}
		>
			{(organization) => (
				<a
					href={tournamentOrganizationPage({
						organizationSlug: organization().slug,
						tournamentName: props.tournament.ctx.name,
					})}
					class={styles.organizer}
				>
					<Avatar url={organization().logoUrl ?? undefined} size="xxs" />
					<span class="truncate">{organization().name}</span>
				</a>
			)}
		</Show>
	);
}
