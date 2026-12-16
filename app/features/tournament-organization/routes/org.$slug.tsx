import { TZDate } from "@date-fns/tz";
import type { JSX } from "@solidjs/web";
import { For, Loading, lazy, Show } from "solid-js";
import { Alert } from "~/components/Alert";
import { Avatar } from "~/components/Avatar";
import { Divider } from "~/components/Divider";
import { LinkButton, SendouButton } from "~/components/elements/Button";
import { SendouDialog } from "~/components/elements/Dialog";
import {
	SendouTab,
	SendouTabList,
	SendouTabPanel,
	SendouTabs,
} from "~/components/elements/Tabs";
import { FormWithConfirm } from "~/components/FormWithConfirm";
import { Image } from "~/components/Image";
import {
	ChartNoAxesColumn,
	Link as LinkIcon,
	Lock,
	LogOut,
	SquarePen,
	Users,
} from "~/components/icons/lucide";
import { LocaleTime } from "~/components/LocaleTime";
import { Main } from "~/components/Main";
import { Pagination } from "~/components/Pagination";
import { Placement } from "~/components/Placement";
import { TierPill } from "~/components/TierPill";
import { UserLink } from "~/components/UserLink";
import { useUser } from "~/features/auth/core/user";
import { BadgeDisplay } from "~/features/badges/components/BadgeDisplay";
import { BannedUsersList } from "~/features/tournament-organization/components/BannedPlayersList";
import {
	tournamentOrganizationEditPage,
	tournamentOrganizationPage,
	tournamentOrganizationStatsPage,
} from "~/features/tournament-organization/tournament-organization-urls";
import { SendouForm } from "~/form/SendouForm";
import { useLoaderData } from "~/glue/matches";
import { useUserIntlPreference } from "~/hooks/intl/useUserIntlPreference";
import { useSearchParamPagination } from "~/hooks/useSearchParamPagination";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { useHasPermission, useHasRole } from "~/modules/permissions/hooks";
import { databaseTimestampToDate } from "~/utils/dates";
import type { MetaFunction } from "~/utils/http";
import { metaTags, type SerializeFrom } from "~/utils/remix";
import type { SendouRouteHandle } from "~/utils/remix.server";
import {
	BLANK_IMAGE_URL,
	calendarEventPage,
	navIconUrl,
	smallImageUrl,
	tournamentPage,
} from "~/utils/urls";
import { EventCalendar } from "../components/EventCalendar";
import { SocialLinksList } from "../components/SocialLinksList";
import type {
	loader,
	OrganizationPageLoaderData,
} from "../loaders/org.$slug.server";
import { TOURNAMENT_SERIES_EVENTS_PER_PAGE } from "../tournament-organization-constants";
import { updateIsEstablishedSchema } from "../tournament-organization-schemas";
import { tournamentOrganizationSearchParams } from "../tournament-organization-search-params";
import styles from "./org.$slug.module.css";

type LoaderData = OrganizationPageLoaderData;
type SeriesData = NonNullable<LoaderData["series"]>;
type LeaderboardEntry = NonNullable<SeriesData["leaderboard"]>[number];

// lazy so the WebGL trophy renderer only loads for the few organizations with trophies
const OrgTrophyGrid = lazy(() => import("../components/OrgTrophyGrid"), {
	export: "OrgTrophyGrid",
});

export const meta: MetaFunction<typeof loader> = (args) => {
	if (!args.loaderData) return [];

	return metaTags({
		title: args.loaderData.organization.name,
		location: args.location,
		description: args.loaderData.isArchived
			? undefined
			: (args.loaderData.organization.description ?? undefined),
		image: args.loaderData.organization.avatarUrl
			? {
					url: args.loaderData.organization.avatarUrl,
					dimensions: { width: 124, height: 124 },
				}
			: undefined,
	});
};

export const handle: SendouRouteHandle = {
	i18n: ["badges", "org", "trophies"],
	breadcrumb: ({ match }) => {
		const data = match.loaderData as SerializeFrom<typeof loader> | undefined;

		if (!data) return [];

		return [
			data.organization.avatarUrl
				? {
						imgPath: data.organization.avatarUrl,
						href: tournamentOrganizationPage({
							organizationSlug: data.organization.slug,
						}),
						type: "IMAGE",
						text: data.organization.name,
					}
				: {
						type: "TEXT",
						href: tournamentOrganizationPage({
							organizationSlug: data.organization.slug,
						}),
						text: data.organization.name,
					},
		];
	},
};

export default function TournamentOrganizationPage() {
	const data = useLoaderData<typeof loader>();

	return (
		<Show
			when={data.isArchived ? data.organization : null}
			fallback={<ActiveOrganization />}
		>
			{(organization) => <ArchivedOrganization organization={organization()} />}
		</Show>
	);
}

/** The loader data of an organization that isn't archived, for the components of its page. */
function useActiveOrganizationData() {
	return useLoaderData<typeof loader>() as LoaderData;
}

function ArchivedOrganization(props: {
	organization: { name: string; avatarUrl: string | null };
}) {
	const { t } = useTranslation(["org"]);
	const isAdmin = useHasRole("ADMIN");

	return (
		<Main class="stack lg items-center">
			<div class="stack md items-center text-center">
				<Avatar size="lg" url={props.organization.avatarUrl ?? undefined} />
				<div class="text-xl font-bold">{props.organization.name}</div>
				<Alert variation="INFO">{t("org:archived.notice")}</Alert>
			</div>
			{isAdmin() ? (
				<FormWithConfirm
					dialogHeading={`Unarchive organization "${props.organization.name}"?`}
					fields={[["_action", "UNARCHIVE_ORGANIZATION"]]}
					submitButtonText="Unarchive"
					submitButtonVariant="primary"
				>
					<SendouButton variant="outlined" size="small">
						Unarchive organization
					</SendouButton>
				</FormWithConfirm>
			) : null}
		</Main>
	);
}

function ActiveOrganization() {
	const data = useActiveOrganizationData();

	return (
		<Main class="stack lg">
			<LogoHeader />
			<InfoTabs />
			{data.organization.series.length > 0 ? (
				<SeriesSelector series={data.organization.series} />
			) : null}
			<Show when={data.series} fallback={<AllTournamentsView />}>
				{(series) => <SeriesView series={series()} />}
			</Show>
		</Main>
	);
}

function LogoHeader() {
	const { t } = useTranslation(["common", "org"]);
	const data = useActiveOrganizationData();
	const user = useUser();
	const canEditOrganization = useHasPermission(() => data.organization, "EDIT");

	const currentMember = () => {
		const userId = user()?.id;
		return userId
			? data.organization.members.find((m) => m.id === userId)
			: undefined;
	};
	const isOrgAdmin = () => currentMember()?.role === "ADMIN";
	const isSoleAdmin = () =>
		isOrgAdmin() &&
		data.organization.members.filter((m) => m.role === "ADMIN").length === 1;

	return (
		<div class="stack horizontal md">
			<Avatar
				size="lg"
				url={data.organization.avatarUrl ?? undefined}
				loading="eager"
			/>
			<div class={["stack sm", styles.logoHeaderText]}>
				<div class="text-xl font-bold">{data.organization.name}</div>
				{canEditOrganization() || currentMember() ? (
					<div class="stack horizontal sm items-start flex-wrap">
						{canEditOrganization() ? (
							<LinkButton
								to={tournamentOrganizationEditPage(data.organization.slug)}
								icon={<SquarePen />}
								size="small"
								variant="outlined"
								testId="edit-org-button"
							>
								{t("common:actions.edit")}
							</LinkButton>
						) : null}
						{isOrgAdmin() ? (
							<LinkButton
								to={tournamentOrganizationStatsPage(data.organization.slug)}
								icon={<ChartNoAxesColumn />}
								size="small"
								variant="outlined"
								testId="org-stats-button"
							>
								{t("org:stats.title")}
							</LinkButton>
						) : null}
						{currentMember() ? (
							isSoleAdmin() ? (
								<SendouDialog
									showHeading={false}
									trigger={
										<SendouButton
											icon={<LogOut />}
											size="small"
											variant="destructive"
										>
											{t("org:leave.action")}
										</SendouButton>
									}
								>
									<p>{t("org:leave.soleAdmin")}</p>
								</SendouDialog>
							) : (
								<FormWithConfirm
									dialogHeading={t("org:leave.confirm", {
										organizationName: data.organization.name,
									})}
									fields={[["_action", "LEAVE_ORGANIZATION"]]}
									submitButtonText={t("org:leave.action")}
								>
									<SendouButton
										icon={<LogOut />}
										size="small"
										variant="destructive"
									>
										{t("org:leave.action")}
									</SendouButton>
								</FormWithConfirm>
							)
						) : null}
					</div>
				) : null}
				<div class="whitespace-pre-wrap text-sm text-lighter">
					{data.organization.description}
				</div>
			</div>
		</div>
	);
}

function InfoTabs() {
	const { t } = useTranslation(["org", "trophies"]);
	const data = useActiveOrganizationData();
	const isAdmin = useHasRole("ADMIN");
	const canBanPlayers = useHasPermission(() => data.organization, "BAN");

	const hasSocials = () =>
		Boolean(data.organization.socials && data.organization.socials.length > 0);
	const hasRewards = () =>
		data.organization.badges.length > 0 || data.trophies.length > 0;

	return (
		<div>
			<SendouTabs keepPanelsMounted>
				<SendouTabList>
					<SendouTab
						id="socials"
						isDisabled={!hasSocials()}
						icon={<LinkIcon />}
					>
						{t("org:edit.form.socialLinks.title")}
					</SendouTab>
					<SendouTab id="members" icon={<Users />}>
						{t("org:edit.form.members.title")}
					</SendouTab>
					<SendouTab
						id="rewards"
						isDisabled={!hasRewards()}
						icon={<Image path={navIconUrl("trophies")} alt="" width={16} />}
					>
						{t("org:edit.form.rewards.title")}
					</SendouTab>
					{canBanPlayers() && data.bannedUsers ? (
						<SendouTab
							id="banned-users"
							icon={<Lock />}
							data-testid="banned-users-tab"
						>
							{t("org:banned.title")}
						</SendouTab>
					) : null}
					{isAdmin() ? (
						<SendouTab id="admin" icon={<Lock />}>
							Admin
						</SendouTab>
					) : null}
				</SendouTabList>
				<SendouTabPanel id="socials">
					<SocialLinksList links={data.organization.socials ?? []} />
				</SendouTabPanel>
				<SendouTabPanel id="members">
					<MembersList />
				</SendouTabPanel>
				<SendouTabPanel id="rewards">
					<RewardsPanel
						badges={data.organization.badges}
						trophies={data.trophies}
					/>
				</SendouTabPanel>
				<Show when={data.bannedUsers}>
					{(bannedUsers) => (
						<SendouTabPanel id="banned-users">
							<BannedUsersList bannedUsers={bannedUsers()} />
						</SendouTabPanel>
					)}
				</Show>
				{isAdmin() ? (
					<SendouTabPanel id="admin">
						<AdminControls />
					</SendouTabPanel>
				) : null}
			</SendouTabs>
		</div>
	);
}

function RewardsPanel(props: {
	badges: LoaderData["organization"]["badges"];
	trophies: LoaderData["trophies"];
}) {
	const { t } = useTranslation(["org", "trophies"]);

	return (
		<div class="stack sm">
			{props.trophies.length > 0 ? (
				<>
					<Divider class="mt-2" smallText>
						{t("trophies:title")}
					</Divider>
					<Loading fallback={null}>
						<OrgTrophyGrid trophies={props.trophies} />
					</Loading>
				</>
			) : null}
			{props.badges.length > 0 ? (
				<>
					<Divider class="mt-2" smallText>
						{t("org:edit.form.badges.title")}
					</Divider>
					<BadgeDisplay badges={props.badges} />
				</>
			) : null}
		</div>
	);
}

function AdminControls() {
	const data = useActiveOrganizationData();

	return (
		<div class="stack sm">
			<SendouForm
				class=""
				schema={updateIsEstablishedSchema}
				defaultValues={{
					isEstablished: Boolean(data.organization.isEstablished),
				}}
				mode="autoSubmit"
			>
				{({ FormField }) => <FormField name="isEstablished" />}
			</SendouForm>
			{data.canBeArchived ? (
				<FormWithConfirm
					dialogHeading={`Archive organization "${data.organization.name}"?`}
					fields={[["_action", "ARCHIVE_ORGANIZATION"]]}
					submitButtonText="Archive"
				>
					<SendouButton variant="minimal-destructive">
						Archive organization
					</SendouButton>
				</FormWithConfirm>
			) : (
				<div class="text-xs text-lighter">
					Only an organization that has played a tournament can be archived
				</div>
			)}
			<FormWithConfirm
				dialogHeading={`Delete organization "${data.organization.name}"?`}
				fields={[["_action", "DELETE_ORGANIZATION"]]}
			>
				<SendouButton variant="minimal-destructive">
					Delete organization
				</SendouButton>
			</FormWithConfirm>
		</div>
	);
}

function MembersList() {
	const { t } = useTranslation(["org"]);
	const data = useActiveOrganizationData();

	return (
		<div class="stack sm text-sm">
			<For each={data.organization.members} keyed={(member) => member.id}>
				{(member) => (
					<UserLink user={member()} size="xs">
						<div>
							<div>{member().username}</div>
							<div class="text-lighter text-xs">
								{member().roleDisplayName ?? t(`org:roles.${member().role}`)}
							</div>
						</div>
					</UserLink>
				)}
			</For>
		</div>
	);
}

function AllTournamentsView() {
	const data = useActiveOrganizationData();

	return (
		<div class={styles.eventsContainer}>
			<EventCalendar
				organizationSlug={data.organization.slug}
				month={data.month}
				year={data.year}
				events={data.events}
				fallbackLogoUrl={
					data.organization.avatarUrl
						? data.organization.avatarUrl
						: BLANK_IMAGE_URL
				}
			/>
			<EventsList filteredByMonth />
		</div>
	);
}

function SeriesView(props: { series: SeriesData }) {
	const { t } = useTranslation(["org"]);

	return (
		<div class="stack md">
			<SeriesHeader series={props.series} />
			<div>
				<SendouTabs keepPanelsMounted>
					<SendouTabList>
						<SendouTab id="events" number={props.series.eventsCount}>
							{t("org:events.tabs.events")}
						</SendouTab>
						<SendouTab id="leaderboard" isDisabled={!props.series.leaderboard}>
							{t("org:events.tabs.leaderboard")}
						</SendouTab>
					</SendouTabList>
					<SendouTabPanel id="events">
						<div class="stack lg">
							<EventsList showYear />
							<EventsPagination series={props.series} />
						</div>
					</SendouTabPanel>
					<SendouTabPanel id="leaderboard">
						<Show when={props.series.leaderboard}>
							{(leaderboard) => (
								<EventLeaderboard
									leaderboard={leaderboard()}
									ownEntry={props.series.ownEntry}
								/>
							)}
						</Show>
					</SendouTabPanel>
				</SendouTabs>
			</div>
		</div>
	);
}

function SeriesHeader(props: { series: SeriesData }) {
	const { t } = useTranslation(["org"]);

	return (
		<div class="stack md">
			<div class="stack horizontal md items-center">
				{props.series.logoUrl ? (
					<img
						alt=""
						src={props.series.logoUrl}
						width={64}
						height={64}
						class="rounded-full"
					/>
				) : null}
				<div>
					<div class="stack horizontal sm items-center">
						<h2 class="text-lg">{props.series.name}</h2>
						{props.series.tentativeTier ? (
							<TierPill tier={props.series.tentativeTier} />
						) : null}
					</div>
					<Show when={props.series.established}>
						{(established) => (
							<div class="text-lighter text-italic text-xs">
								{t("org:events.established.short")}{" "}
								<LocaleTime
									date={established()}
									options={{ month: "numeric", year: "numeric" }}
									inline
								/>
							</div>
						)}
					</Show>
				</div>
			</div>
			<div class="text-sm whitespace-pre-wrap">{props.series.description}</div>
		</div>
	);
}

function SeriesSelector(props: {
	series: LoaderData["organization"]["series"];
}) {
	const { t } = useTranslation(["org"]);

	return (
		<div class="stack horizontal md flex-wrap">
			<SeriesButton>{t("org:events.all")}</SeriesButton>
			<For each={props.series} keyed={(eachSeries) => eachSeries.id}>
				{(eachSeries) => (
					<SeriesButton seriesId={eachSeries().id}>
						{eachSeries().name}
					</SeriesButton>
				)}
			</For>
		</div>
	);
}

function SeriesButton(props: { children: JSX.Element; seriesId?: number }) {
	const data = useActiveOrganizationData();

	return (
		<LinkButton
			variant="minimal"
			size="small"
			preventScrollReset
			to={tournamentOrganizationPage({
				organizationSlug: data.organization.slug,
				seriesId: props.seriesId,
			})}
		>
			{props.children}
		</LinkButton>
	);
}

function EventsList(props: { showYear?: boolean; filteredByMonth?: boolean }) {
	const { t } = useTranslation(["org"]);
	const data = useActiveOrganizationData();
	const { timeZone } = useUserIntlPreference();

	const startMonth = (startsAt: number) => {
		const zone = timeZone();

		return (
			zone
				? new TZDate(startsAt * 1000, zone)
				: databaseTimestampToDate(startsAt)
		).getMonth();
	};

	const events = () =>
		props.filteredByMonth
			? data.events.filter((event) => startMonth(event.startsAt) === data.month)
			: data.events;
	const pastEvents = () =>
		events().filter((event) => event.startsAt < data.now);
	const upcomingEvents = () =>
		events().filter((event) => event.startsAt >= data.now);

	return (
		<div class="w-full stack xs">
			{upcomingEvents().length > 0 ? (
				<SectionDivider>{t("org:events.upcoming")}</SectionDivider>
			) : null}
			<div class="stack md">
				<For each={upcomingEvents()} keyed={(event) => event.eventId}>
					{(event) => <EventInfo event={event()} showYear={props.showYear} />}
				</For>
			</div>
			{pastEvents().length > 0 ? (
				<SectionDivider>{t("org:events.past")}</SectionDivider>
			) : null}
			<div class="stack md">
				<For each={pastEvents()} keyed={(event) => event.eventId}>
					{(event) => <EventInfo event={event()} showYear={props.showYear} />}
				</For>
			</div>
		</div>
	);
}

function SectionDivider(props: { children: JSX.Element }) {
	return <div class={styles.sectionDivider}>{props.children}</div>;
}

function EventInfo(props: {
	event: LoaderData["events"][number];
	showYear?: boolean;
}) {
	return (
		<div class="stack sm">
			<a
				href={
					props.event.tournamentId
						? tournamentPage(props.event.tournamentId)
						: calendarEventPage(props.event.eventId)
				}
				class={styles.eventInfo}
			>
				{props.event.logoUrl ? (
					<img
						src={smallImageUrl(props.event.logoUrl)}
						alt={props.event.name}
						width={38}
						height={38}
					/>
				) : null}
				<div class={styles.eventName}>
					<div>{props.event.name}</div>
					<LocaleTime
						date={props.event.startsAt}
						options={{
							day: "numeric",
							month: "numeric",
							hour: "numeric",
							minute: "numeric",
							year: props.showYear ? "numeric" : undefined,
						}}
						class={styles.eventInfoTime}
					/>
				</div>
			</a>
			<EventWinners
				tournamentWinners={props.event.tournamentWinners}
				eventWinners={props.event.eventWinners}
			/>
		</div>
	);
}

function EventWinners(props: {
	tournamentWinners: LoaderData["events"][number]["tournamentWinners"];
	eventWinners: LoaderData["events"][number]["eventWinners"];
}) {
	const winners = () =>
		props.tournamentWinners.length > 0
			? props.tournamentWinners
			: props.eventWinners;

	return (
		<Show when={winners().length > 0}>
			<div class="stack md">
				<For each={winners()} keyed={(winner) => winner.id}>
					{(winner) => (
						<div class="stack xs">
							<div
								class={[
									styles.eventWinnerName,
									"stack horizontal sm items-center font-semi-bold",
								]}
							>
								<Placement placement={1} size={24} />
								{winner().avatarUrl ? (
									<img
										src={smallImageUrl(winner().avatarUrl!)}
										alt=""
										width={24}
										height={24}
										class="rounded-full"
									/>
								) : null}
								{winner().name}
							</div>
							<div class="stack xs horizontal">
								<For each={winner().members} keyed={(member) => member.id}>
									{(member) => <Avatar user={member()} size="xxs" />}
								</For>
							</div>
						</div>
					)}
				</For>
			</div>
		</Show>
	);
}

function EventsPagination(props: { series: SeriesData }) {
	const pagesCount = () =>
		Math.ceil(
			(props.series.eventsCount ?? 0) / TOURNAMENT_SERIES_EVENTS_PER_PAGE,
		);
	const pagination = useSearchParamPagination({
		definition: tournamentOrganizationSearchParams,
		currentPage: () => props.series.page,
		pagesCount,
	});

	return (
		<Show when={props.series.eventsCount && pagesCount() > 1}>
			<Pagination
				currentPage={pagination.currentPage()}
				pagesCount={pagination.pagesCount()}
				nextPage={pagination.nextPage}
				previousPage={pagination.previousPage}
				setPage={pagination.setPage}
			/>
		</Show>
	);
}

function EventLeaderboard(props: {
	leaderboard: LeaderboardEntry[];
	ownEntry?: SeriesData["ownEntry"];
}) {
	return (
		<div class="stack md">
			<Show when={props.ownEntry}>
				{(ownEntry) => (
					<>
						<ol class={styles.leaderboardList} start={ownEntry().placement}>
							<li>
								<EventLeaderboardRow entry={ownEntry().entry} />
							</li>
						</ol>
						<Divider />
					</>
				)}
			</Show>
			<ol class={styles.leaderboardList}>
				<For each={props.leaderboard} keyed={(entry) => entry.user.id}>
					{(entry) => (
						<li>
							<EventLeaderboardRow entry={entry()} />
						</li>
					)}
				</For>
			</ol>
		</div>
	);
}

function EventLeaderboardRow(props: { entry: LeaderboardEntry }) {
	return (
		<div class={styles.leaderboardListRow}>
			<UserLink user={props.entry.user} size="xs" class="font-semi-bold" />
			<div class="stack sm horizontal items-center text-lighter font-semi-bold">
				<span class="text-main-forced">{props.entry.points}p</span>{" "}
				<Placement placement={1} /> ×{props.entry.placements.first}
				<Placement placement={2} /> ×{props.entry.placements.second}
				<Placement placement={3} /> ×{props.entry.placements.third}
			</div>
		</div>
	);
}
