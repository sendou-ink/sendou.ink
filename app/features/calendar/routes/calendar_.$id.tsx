import type { RouteProps } from "@solidjs/router";
import { defineFileRoute } from "@solidjs/router/fs";
import { createMemo, For, Show } from "solid-js";
import { Avatar } from "~/components/Avatar";
import { LinkButton, SendouButton } from "~/components/elements/Button";
import { SendouSection } from "~/components/elements/Section";
import { FormWithConfirm } from "~/components/FormWithConfirm";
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
import { useMetaTags } from "~/hooks/useMetaTags";
import { useMutation } from "~/hooks/useMutation";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { useHasPermission } from "~/modules/permissions/hooks";
import type { RouteBreadcrumb } from "~/utils/breadcrumb";
import { ogPageImage } from "~/utils/meta-tags";
import {
	CALENDAR_PAGE,
	calendarEventPage,
	calendarReportWinnersPage,
	navIconUrl,
	resolveBaseUrl,
} from "~/utils/urls";
import * as mutations from "../api/calendar-event-mutations";
import type { CalendarEventData } from "../api/calendar-event-queries";
import * as queries from "../api/calendar-event-queries";
import styles from "../calendar-event.module.css";
import { Tags } from "../components/Tags";

export const route = defineFileRoute("/calendar/:id", {
	preload: ({ params }) => {
		void queries.calendarEvent(params.id);
	},
});

export const breadcrumb: RouteBreadcrumb = async (params) => {
	const calendarCrumb = {
		imgPath: navIconUrl("calendar"),
		href: CALENDAR_PAGE,
		type: "IMAGE" as const,
	};

	// the page shows the query's error (a missing event), the breadcrumbs just leave the name out
	const data = await queries.calendarEvent(params.id).catch(() => null);
	// a tournament's event redirects
	if (!data) return [calendarCrumb];

	return [
		calendarCrumb,
		{
			text: data.event.name,
			href: calendarEventPage(data.event.eventId),
			type: "TEXT",
		},
	];
};

export default function CalendarEventPage(props: RouteProps<"/calendar/:id">) {
	const data = createMemo(() => queries.calendarEvent(props.params.id));
	const { t } = useTranslation(["common", "calendar"]);
	const canEdit = useHasPermission(() => data().event, "EDIT");
	const canReportWinners = useHasPermission(
		() => data().event,
		"REPORT_WINNERS",
	);
	const canDelete = useHasPermission(() => data().event, "DELETE");
	const deleteEvent = useMutation(mutations.deleteEvent);

	useMetaTags(() => ({
		title: data().event.name,
		image: ogPageImage("calendar"),
		description:
			data().event.description ??
			`Splatoon competitive event hosted on ${resolveBaseUrl(data().event.bracketUrl)}`,
	}));

	return (
		<Main class="stack lg">
			<section class="stack md">
				<div class={styles.identity}>
					<Show when={data().event.logoUrl}>
						{(logoUrl) => (
							<img
								src={logoUrl()}
								alt=""
								class={styles.logo}
								width={96}
								height={96}
								data-testid="event-logo"
							/>
						)}
					</Show>
					<div class={["stack sm", styles.title]}>
						<div class={styles.times}>
							<For
								each={data().event.startTimes}
								keyed={(startTime) => startTime.epochMilliseconds}
							>
								{(startTime, i) => (
									<>
										<span
											class={[
												styles.day,
												{
													hidden: data().event.startTimes.length === 1,
												},
											]}
										>
											{t("calendar:day", {
												number: i() + 1,
											})}
										</span>
										<VenueLocaleTime
											date={startTime()}
											venueTimezone={data().event.venue?.timezone}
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
						<div class="stack xs">
							<h2>{data().event.name}</h2>
							<Tags tags={data().event.tags} />
						</div>
					</div>
				</div>
				<div class="stack md">
					<Show when={data().event.venue}>
						{(venue) => <VenueInfo venue={venue()} />}
					</Show>
					<div class="stack horizontal sm flex-wrap">
						<Show when={data().event.discordUrl}>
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
							to={data().event.bracketUrl}
							variant="outlined"
							size="small"
							isExternal
						>
							{resolveBaseUrl(data().event.bracketUrl)}
						</LinkButton>
						<Show when={canEdit()}>
							<LinkButton
								size="small"
								to={calendarEditPage(data().event.eventId)}
							>
								{t("common:actions.edit")}
							</LinkButton>
						</Show>
						<Show when={canReportWinners()}>
							<LinkButton
								size="small"
								to={calendarReportWinnersPage(data().event.eventId)}
							>
								{t("calendar:actions.reportWinners")}
							</LinkButton>
						</Show>
					</div>
				</div>
			</section>
			<Results data={data()} />
			<BadgePrizes data={data()} />
			<MapPoolInfo data={data()} />
			<div class="stack md">
				<Description data={data()} />
				<Show when={canDelete()}>
					<FormWithConfirm
						dialogHeading={t("calendar:actions.delete.confirm", {
							name: data().event.name,
						})}
						onConfirm={() => void deleteEvent(data().event.eventId)}
					>
						<SendouButton
							class="ml-auto"
							size="small"
							variant="minimal-destructive"
							isPending={deleteEvent.pending()}
						>
							{t("calendar:actions.delete")}
						</SendouButton>
					</FormWithConfirm>
				</Show>
			</div>
		</Main>
	);
}

function Results(props: { data: CalendarEventData }) {
	const { t } = useTranslation(["common", "calendar"]);

	const isTeamResults = () =>
		props.data.results.some((result) => result.players.length > 1);

	return (
		<Show when={props.data.results.length}>
			<SendouSection title={t("calendar:results")}>
				<div class={styles.resultsSection}>
					<Show when={props.data.event.participantCount}>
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
							<For each={props.data.results}>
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

function BadgePrizes(props: { data: CalendarEventData }) {
	const { t } = useTranslation(["calendar"]);

	return (
		<Show
			when={
				props.data.event.badgePrizes && props.data.event.badgePrizes.length > 0
			}
		>
			<SendouSection title={t("calendar:badgePrizes")}>
				<div class={styles.badgePrizesSection}>
					<BadgeDisplay badges={props.data.event.badgePrizes ?? []} compact />
				</div>
			</SendouSection>
		</Show>
	);
}

function MapPoolInfo(props: { data: CalendarEventData }) {
	const { t } = useTranslation(["calendar"]);

	const mapPool = () =>
		props.data.event.mapPool && props.data.event.mapPool.length > 0
			? new MapPool(props.data.event.mapPool)
			: null;

	return (
		<Show when={mapPool()}>
			{(shownMapPool) => (
				<SendouSection title={t("calendar:forms.mapPool")}>
					<div class={styles.mapPoolSection}>
						<MapPoolStages mapPool={shownMapPool()} />
					</div>
				</SendouSection>
			)}
		</Show>
	);
}

function Description(props: { data: CalendarEventData }) {
	const { t } = useTranslation();

	return (
		<SendouSection title={t("forms.description")}>
			<div class="stack sm">
				<div class={styles.author}>
					<Avatar
						user={{
							id: props.data.event.authorId,
							avatar: props.data.event.avatar,
						}}
						size="xs"
					/>
					<span class="truncate">{props.data.event.username}</span>
				</div>
				<Show when={props.data.event.description}>
					{(description) => (
						<div class="whitespace-pre-wrap">{description()}</div>
					)}
				</Show>
			</div>
		</SendouSection>
	);
}
