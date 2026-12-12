// twin-of: calendar.$id.tsx@a7ecc1c46704

import { For, Show } from "solid-js";
import { Avatar } from "~/components/Avatar";
import { LinkButton, SendouButton } from "~/components/elements/Button";
import { SendouSection } from "~/components/elements/Section";
import { FormWithConfirm } from "~/components/FormWithConfirm";
import { Image } from "~/components/Image";
import { Main } from "~/components/Main";
import { MapPoolStages } from "~/components/MapPoolStages";
import { Placement } from "~/components/Placement";
import { Table } from "~/components/Table";
import { UserLink } from "~/components/UserLink";
import { VenueLocaleTime } from "~/components/VenueLocaleTime";
import { BadgeDisplay } from "~/features/badges/components/BadgeDisplay";
import { calendarEditPage } from "~/features/calendar/calendar-urls";
import { VenueInfo } from "~/features/calendar/components/VenueInfo";
import { MapPool } from "~/features/map-list-generator/core/map-pool";
import { mapsPageWithMapPool } from "~/features/map-list-generator/map-list-generator-urls";
import { useLoaderData } from "~/glue/matches";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { useHasPermission } from "~/modules/permissions/hooks";
import type { MetaFunction } from "~/utils/http";
import type { SendouRouteHandle } from "~/utils/remix.server";
import {
	CALENDAR_PAGE,
	calendarEventPage,
	calendarReportWinnersPage,
	navIconUrl,
	resolveBaseUrl,
} from "~/utils/urls";
import {
	metaTags,
	ogPageImage,
	type SerializeFrom,
} from "../../../utils/remix";
import styles from "../calendar-event.module.css";
import { Tags } from "../components/Tags";
import type { loader } from "../loaders/calendar.$id.server";

export const meta: MetaFunction = (args) => {
	const data = args.loaderData as SerializeFrom<typeof loader>;

	if (!data) return [];

	return metaTags({
		title: data.event.name,
		image: ogPageImage("calendar"),
		location: args.location,
		description:
			data.event.description ??
			`Splatoon competitive event hosted on ${resolveBaseUrl(data.event.bracketUrl)}`,
	});
};

export const handle: SendouRouteHandle = {
	i18n: ["badges", "calendar", "game-misc"],
	breadcrumb: ({ match }) => {
		const data = match.loaderData as SerializeFrom<typeof loader> | undefined;

		if (!data) return [];

		return [
			{
				imgPath: navIconUrl("calendar"),
				href: CALENDAR_PAGE,
				type: "IMAGE",
			},
			{
				text: data.event.name,
				href: calendarEventPage(data.event.eventId),
				type: "TEXT",
			},
		];
	},
};

export default function CalendarEventPage() {
	const data = useLoaderData<typeof loader>();
	const { t } = useTranslation(["common", "calendar"]);
	const canEdit = useHasPermission(() => data.event, "EDIT");
	const canReportWinners = useHasPermission(() => data.event, "REPORT_WINNERS");
	const canDelete = useHasPermission(() => data.event, "DELETE");

	return (
		<Main class="stack lg">
			<section class="stack sm">
				<div class={styles.times}>
					<For each={data.event.startTimes}>
						{(startTime, i) => (
							<>
								<span
									class={[
										styles.day,
										{
											hidden: data.event.startTimes.length === 1,
										},
									]}
								>
									{t("calendar:day", {
										number: i() + 1,
									})}
								</span>
								<VenueLocaleTime
									date={startTime}
									venueTimezone={data.event.venue?.timezone}
									options={{
										hour: "numeric",
										minute: "numeric",
										day: "numeric",
										month: "numeric",
										weekday: "long",
										year: "numeric",
									}}
								/>
							</>
						)}
					</For>
				</div>
				<div class="stack md">
					<div class="stack xs">
						<h2>{data.event.name}</h2>
						<Tags tags={data.event.tags} />
					</div>
					<Show when={data.event.venue}>
						{(venue) => <VenueInfo venue={venue()} />}
					</Show>
					<div class="stack horizontal sm flex-wrap">
						<Show when={data.event.discordUrl}>
							{(discordUrl) => (
								<LinkButton
									to={discordUrl()}
									variant="outlined"
									size="small"
									isExternal
								>
									Discord
								</LinkButton>
							)}
						</Show>
						<LinkButton
							to={data.event.bracketUrl}
							variant="outlined"
							size="small"
							isExternal
						>
							{resolveBaseUrl(data.event.bracketUrl)}
						</LinkButton>
						<Show when={canEdit()}>
							<LinkButton
								size="small"
								to={calendarEditPage(data.event.eventId)}
							>
								{t("common:actions.edit")}
							</LinkButton>
						</Show>
						<Show when={canReportWinners()}>
							<LinkButton
								size="small"
								to={calendarReportWinnersPage(data.event.eventId)}
							>
								{t("calendar:actions.reportWinners")}
							</LinkButton>
						</Show>
					</div>
				</div>
			</section>
			<Results />
			<BadgePrizes />
			<MapPoolInfo />
			<div class="stack md">
				<Description />
				<Show when={canDelete()}>
					<FormWithConfirm
						dialogHeading={t("calendar:actions.delete.confirm", {
							name: data.event.name,
						})}
					>
						<SendouButton
							class="ml-auto"
							size="small"
							variant="minimal-destructive"
							type="submit"
						>
							{t("calendar:actions.delete")}
						</SendouButton>
					</FormWithConfirm>
				</Show>
			</div>
		</Main>
	);
}

function Results() {
	const { t } = useTranslation(["common", "calendar"]);
	const data = useLoaderData<typeof loader>();

	const isTeamResults = () =>
		data.results.some((result) => result.players.length > 1);

	return (
		<Show when={data.results.length}>
			<SendouSection title={t("calendar:results")}>
				<div class={styles.resultsSection}>
					<Show when={data.event.participantCount}>
						{(participantCount) => (
							<div class={styles.resultsParticipantCount}>
								{isTeamResults()
									? t("calendar:participatedCount", {
											count: participantCount(),
										})
									: t("calendar:participatedPlayerCount", {
											count: participantCount(),
										})}
							</div>
						)}
					</Show>
					<Table>
						<thead>
							<tr>
								<th>{t("calendar:forms.team.placing")}</th>
								<th>{t("common:forms.name")}</th>
								<th>{t("calendar:members")}</th>
							</tr>
						</thead>
						<tbody>
							<For each={data.results}>
								{(result) => (
									<tr>
										<td class="pl-4">
											<Placement placement={result.placement} />
										</td>
										<td>
											<div class={styles.resultsTeamName}>
												{result.teamName}
											</div>
										</td>
										<td>
											<ul class={styles.resultsPlayers}>
												<For each={result.players}>
													{(player) => (
														<li class="flex items-center">
															<UserLink user={player} />
														</li>
													)}
												</For>
											</ul>
										</td>
									</tr>
								)}
							</For>
						</tbody>
					</Table>
				</div>
			</SendouSection>
		</Show>
	);
}

function BadgePrizes() {
	const { t } = useTranslation(["calendar"]);
	const data = useLoaderData<typeof loader>();

	return (
		<Show when={data.event.badgePrizes && data.event.badgePrizes.length > 0}>
			<SendouSection title={t("calendar:badgePrizes")}>
				<div class={styles.badgePrizesSection}>
					<BadgeDisplay badges={data.event.badgePrizes ?? []} compact />
				</div>
			</SendouSection>
		</Show>
	);
}

function MapPoolInfo() {
	const { t } = useTranslation(["calendar"]);
	const data = useLoaderData<typeof loader>();

	const mapPool = () =>
		data.event.mapPool && data.event.mapPool.length > 0
			? new MapPool(data.event.mapPool)
			: null;

	return (
		<Show when={mapPool()}>
			{(shownMapPool) => (
				<SendouSection title={t("calendar:forms.mapPool")}>
					<div class={styles.mapPoolSection}>
						<MapPoolStages mapPool={shownMapPool()} />
						<LinkButton
							class={styles.createMapListLink}
							to={mapsPageWithMapPool(shownMapPool())}
							variant="outlined"
							size="small"
						>
							<Image alt="" path={navIconUrl("maps")} width={22} height={22} />
							{t("calendar:createMapList")}
						</LinkButton>
					</div>
				</SendouSection>
			)}
		</Show>
	);
}

function Description() {
	const { t } = useTranslation();
	const data = useLoaderData<typeof loader>();

	return (
		<SendouSection title={t("forms.description")}>
			<div class="stack sm">
				<div class={styles.author}>
					<Avatar
						user={{ id: data.event.authorId, avatar: data.event.avatar }}
						size="xs"
					/>
					<span class="truncate">{data.event.username}</span>
				</div>
				<Show when={data.event.description}>
					{(description) => (
						<div class="whitespace-pre-wrap">{description()}</div>
					)}
				</Show>
			</div>
		</SendouSection>
	);
}
