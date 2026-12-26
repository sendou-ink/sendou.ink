import { TZDate } from "@date-fns/tz";
import type { RouteProps } from "@solidjs/router";
import { defineFileRoute } from "@solidjs/router/fs";
import type { JSX } from "@solidjs/web";
import {
	type Accessor,
	createContext,
	createMemo,
	createSignal,
	For,
	Loading,
	lazy,
	Show,
	useContext,
} from "solid-js";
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
import { tournamentLandingPage } from "~/features/tournament/tournament-urls";
import { BannedUsersList } from "~/features/tournament-organization/components/BannedPlayersList";
import {
	tournamentOrganizationEditPage,
	tournamentOrganizationPage,
	tournamentOrganizationStatsPage,
} from "~/features/tournament-organization/tournament-organization-urls";
import { SendouForm } from "~/form/SendouForm";
import { useUserIntlPreference } from "~/hooks/intl/useUserIntlPreference";
import { useMetaTags } from "~/hooks/useMetaTags";
import { type Mutation, useMutation } from "~/hooks/useMutation";
import { useSearchParamPagination } from "~/hooks/useSearchParamPagination";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { useHasPermission, useHasRole } from "~/modules/permissions/hooks";
import { useLocationSearchParams } from "~/modules/search-params/hooks";
import { databaseTimestampToDate } from "~/utils/dates";
import type { SendouRouteHandle } from "~/utils/route-handle";
import {
	BLANK_IMAGE_URL,
	calendarEventPage,
	navIconUrl,
	smallImageUrl,
} from "~/utils/urls";
import * as mutations from "../api/organization-mutations";
import type {
	ActiveOrganizationData,
	OrganizationEventsData,
	OrganizationSeriesData,
} from "../api/organization-queries";
import * as queries from "../api/organization-queries";
import { EventCalendar } from "../components/EventCalendar";
import { SocialLinksList } from "../components/SocialLinksList";
import { TOURNAMENT_SERIES_EVENTS_PER_PAGE } from "../tournament-organization-constants";
import { updateIsEstablishedSchema } from "../tournament-organization-schemas";
import { tournamentOrganizationSearchParams } from "../tournament-organization-search-params";
import styles from "./org.$slug.module.css";

export const route = defineFileRoute("/org/:slug", {
	preload: ({ params, location }) => {
		void queries.organizationDetails(params.slug);
		const searchParams = tournamentOrganizationSearchParams.parse(
			new URLSearchParams(location.search),
		);
		void queries.organizationEvents(params.slug, searchParams);
		const { series, source } = searchParams;
		if (series || source) {
			void queries.organizationSeries(params.slug, {
				series,
				source,
			});
		}
	},
});

type LeaderboardEntry = NonNullable<
	OrganizationSeriesData["leaderboard"]
>[number];

// lazy so the WebGL trophy renderer only loads for the few organizations with trophies
const OrgTrophyGrid = lazy(() => import("../components/OrgTrophyGrid"), {
	export: "OrgTrophyGrid",
});

export const handle: SendouRouteHandle = {
	i18n: ["badges", "org", "trophies"],
	breadcrumb: async ({ match }) => {
		// the page shows the query's error (a missing organization), the breadcrumb just leaves it out
		const data = await queries
			.organizationDetails(match.params.slug as string)
			.catch(() => null);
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

interface OrganizationPageValue {
	organization: Accessor<ActiveOrganizationData>;
	events: Accessor<OrganizationEventsData>;
	archive: Mutation<[slug: string], unknown>;
	delete: Mutation<[slug: string], unknown>;
}

const OrganizationPageContext = createContext<OrganizationPageValue>();

export default function TournamentOrganizationPage(
	props: RouteProps<"/org/:slug">,
) {
	const data = createMemo(() => queries.organizationDetails(props.params.slug));
	// created here as the views calling them are gone once the data they change lands
	const archive = useMutation(mutations.archiveOrganization);
	const unarchive = useMutation(mutations.unarchiveOrganization);
	const deleteOrganization = useMutation(mutations.deleteOrganization);

	const activeOrganization = () => {
		const value = data();

		return value.isArchived ? null : value;
	};

	useMetaTags(() => {
		const value = data();

		return {
			title: value.organization.name,
			description: value.isArchived
				? undefined
				: (value.organization.description ?? undefined),
			image: value.organization.avatarUrl
				? {
						url: value.organization.avatarUrl,
						dimensions: { width: 124, height: 124 },
					}
				: undefined,
		};
	});

	return (
		<Show
			when={activeOrganization()}
			fallback={
				<ArchivedOrganization
					organization={data().organization}
					onUnarchive={() => void unarchive(data().organization.slug)}
				/>
			}
		>
			{(organization) => (
				<ActiveOrganization
					organization={organization}
					archive={archive}
					delete={deleteOrganization}
				/>
			)}
		</Show>
	);
}

/** The data and mutations of the page of an organization that isn't archived, for its components. */
function useOrganizationPage() {
	const value = useContext(OrganizationPageContext);
	if (!value) throw new Error("useOrganizationPage outside of its page");

	return value;
}

function ArchivedOrganization(props: {
	organization: { name: string; avatarUrl: string | null };
	onUnarchive: () => void;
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
					onConfirm={props.onUnarchive}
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

function ActiveOrganization(props: {
	organization: Accessor<ActiveOrganizationData>;
	archive: OrganizationPageValue["archive"];
	delete: OrganizationPageValue["delete"];
}) {
	const searchParams = useLocationSearchParams(
		tournamentOrganizationSearchParams,
	);
	const slug = () => props.organization().organization.slug;
	const events = createMemo(() =>
		queries.organizationEvents(slug(), searchParams()),
	);
	const shownSeries = createMemo(() => {
		const { series, source } = searchParams();

		return series || source
			? queries.organizationSeries(slug(), { series, source })
			: null;
	});

	return (
		<Show when={events()}>
			{(loadedEvents) => (
				<OrganizationPageContext
					value={{
						organization: props.organization,
						events: loadedEvents,
						archive: props.archive,
						delete: props.delete,
					}}
				>
					<Main class="stack lg">
						<LogoHeader />
						<InfoTabs />
						{props.organization().organization.series.length > 0 ? (
							<SeriesSelector
								series={props.organization().organization.series}
							/>
						) : null}
						<Show when={shownSeries()} fallback={<AllTournamentsView />}>
							{(series) => <SeriesView series={series()} />}
						</Show>
					</Main>
				</OrganizationPageContext>
			)}
		</Show>
	);
}

function LogoHeader() {
	const { t } = useTranslation(["common", "org"]);
	const page = useOrganizationPage();
	const user = useUser();
	const leave = useMutation(mutations.leaveOrganization);
	const canEditOrganization = useHasPermission(
		() => page.organization().organization,
		"EDIT",
	);

	const currentMember = () => {
		const userId = user()?.id;
		return userId
			? page.organization().organization.members.find((m) => m.id === userId)
			: undefined;
	};
	const isOrgAdmin = () => currentMember()?.role === "ADMIN";
	const isSoleAdmin = () =>
		isOrgAdmin() &&
		page.organization().organization.members.filter((m) => m.role === "ADMIN")
			.length === 1;

	return (
		<div class="stack horizontal md">
			<Avatar
				size="lg"
				url={page.organization().organization.avatarUrl ?? undefined}
				loading="eager"
			/>
			<div class={["stack sm", styles.logoHeaderText]}>
				<div class="text-xl font-bold">
					{page.organization().organization.name}
				</div>
				{canEditOrganization() || currentMember() ? (
					<div class="stack horizontal sm items-start flex-wrap">
						{canEditOrganization() ? (
							<LinkButton
								to={tournamentOrganizationEditPage(
									page.organization().organization.slug,
								)}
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
								to={tournamentOrganizationStatsPage(
									page.organization().organization.slug,
								)}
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
									heading={t("org:leave.action")}
									showCloseButton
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
										organizationName: page.organization().organization.name,
									})}
									onConfirm={() =>
										void leave(page.organization().organization.slug)
									}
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
					{page.organization().organization.description}
				</div>
			</div>
		</div>
	);
}

function InfoTabs() {
	const { t } = useTranslation(["org", "trophies"]);
	const page = useOrganizationPage();
	const isAdmin = useHasRole("ADMIN");
	const canBanPlayers = useHasPermission(
		() => page.organization().organization,
		"BAN",
	);

	const hasSocials = () =>
		(page.organization().organization.socials ?? []).length > 0;
	const hasRewards = () =>
		page.organization().organization.badges.length > 0 ||
		page.organization().hasTrophies;
	// the panel is mounted hidden, its trophies are loaded and drawn once it is first shown
	const [hasOpenedRewards, setHasOpenedRewards] = createSignal(false);

	return (
		<div>
			<SendouTabs
				keepPanelsMounted
				onSelectionChange={(key) => {
					if (key === "rewards") setHasOpenedRewards(true);
				}}
			>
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
					{canBanPlayers() ? (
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
					<SocialLinksList
						links={page.organization().organization.socials ?? []}
					/>
				</SendouTabPanel>
				<SendouTabPanel id="members">
					<MembersList />
				</SendouTabPanel>
				<SendouTabPanel id="rewards">
					<Show when={hasOpenedRewards()}>
						<RewardsPanel />
					</Show>
				</SendouTabPanel>
				{canBanPlayers() ? (
					<SendouTabPanel id="banned-users">
						<BannedUsersPanel />
					</SendouTabPanel>
				) : null}
				{isAdmin() ? (
					<SendouTabPanel id="admin">
						<AdminControls />
					</SendouTabPanel>
				) : null}
			</SendouTabs>
		</div>
	);
}

function RewardsPanel() {
	const { t } = useTranslation(["org", "trophies"]);
	const page = useOrganizationPage();
	const organization = () => page.organization().organization;

	return (
		<div class="stack sm">
			{page.organization().hasTrophies ? (
				<>
					<Divider class="mt-2" smallText>
						{t("trophies:title")}
					</Divider>
					<OrganizationTrophyGrid slug={organization().slug} />
				</>
			) : null}
			{organization().badges.length > 0 ? (
				<>
					<Divider class="mt-2" smallText>
						{t("org:edit.form.badges.title")}
					</Divider>
					<BadgeDisplay badges={organization().badges} />
				</>
			) : null}
		</div>
	);
}

function OrganizationTrophyGrid(props: { slug: string }) {
	const trophies = createMemo(() => queries.organizationTrophies(props.slug));

	return (
		<Loading fallback={null}>
			<OrgTrophyGrid trophies={trophies()} />
		</Loading>
	);
}

function BannedUsersPanel() {
	const page = useOrganizationPage();

	return (
		<Show when={page.organization().bannedUsers}>
			{(shownBannedUsers) => (
				<BannedUsersList
					organizationSlug={page.organization().organization.slug}
					bannedUsers={shownBannedUsers()}
				/>
			)}
		</Show>
	);
}

function AdminControls() {
	const page = useOrganizationPage();

	return (
		<div class="stack sm">
			<SendouForm
				class=""
				schema={updateIsEstablishedSchema}
				defaultValues={{
					organizationSlug: page.organization().organization.slug,
					isEstablished: Boolean(
						page.organization().organization.isEstablished,
					),
				}}
				mode="autoSubmit"
				mutation={mutations.updateIsEstablished}
			>
				{({ FormField }) => <FormField name="isEstablished" />}
			</SendouForm>
			{page.organization().canBeArchived ? (
				<FormWithConfirm
					dialogHeading={`Archive organization "${page.organization().organization.name}"?`}
					onConfirm={() =>
						void page.archive(page.organization().organization.slug)
					}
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
				dialogHeading={`Delete organization "${page.organization().organization.name}"?`}
				onConfirm={() =>
					void page.delete(page.organization().organization.slug)
				}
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
	const page = useOrganizationPage();

	return (
		<div class="stack sm text-sm">
			<For
				each={page.organization().organization.members}
				keyed={(member) => member.id}
			>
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
	const page = useOrganizationPage();

	return (
		<div class={styles.eventsContainer}>
			<EventCalendar
				organizationSlug={page.organization().organization.slug}
				month={page.events().month}
				year={page.events().year}
				events={page.events().events}
				fallbackLogoUrl={
					page.organization().organization.avatarUrl || BLANK_IMAGE_URL
				}
			/>
			<EventsList filteredByMonth />
		</div>
	);
}

function SeriesView(props: { series: OrganizationSeriesData }) {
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
							<EventsPagination eventsCount={props.series.eventsCount ?? 0} />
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

function SeriesHeader(props: { series: OrganizationSeriesData }) {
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
	series: ActiveOrganizationData["organization"]["series"];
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
	const page = useOrganizationPage();

	return (
		<LinkButton
			variant="minimal"
			size="small"
			preventScrollReset
			to={tournamentOrganizationPage({
				organizationSlug: page.organization().organization.slug,
				seriesId: props.seriesId,
			})}
		>
			{props.children}
		</LinkButton>
	);
}

function EventsList(props: { showYear?: boolean; filteredByMonth?: boolean }) {
	const { t } = useTranslation(["org"]);
	const page = useOrganizationPage();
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
			? page
					.events()
					.events.filter(
						(event) => startMonth(event.startsAt) === page.events().month,
					)
			: page.events().events;
	const pastEvents = () =>
		events().filter((event) => event.startsAt < page.events().now);
	const upcomingEvents = () =>
		events().filter((event) => event.startsAt >= page.events().now);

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
	event: OrganizationEventsData["events"][number];
	showYear?: boolean;
}) {
	return (
		<div class="stack sm">
			<a
				href={
					props.event.tournamentId
						? tournamentLandingPage({
								tournamentId: props.event.tournamentId,
								status: props.event.tournamentStatus,
							})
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
	tournamentWinners: OrganizationEventsData["events"][number]["tournamentWinners"];
	eventWinners: OrganizationEventsData["events"][number]["eventWinners"];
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

function EventsPagination(props: { eventsCount: number }) {
	const page = useOrganizationPage();
	const pagesCount = () =>
		Math.ceil(props.eventsCount / TOURNAMENT_SERIES_EVENTS_PER_PAGE);
	const pagination = useSearchParamPagination({
		definition: tournamentOrganizationSearchParams,
		currentPage: () => page.events().page,
		pagesCount,
	});

	return (
		<Show when={pagesCount() > 1}>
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
	ownEntry?: OrganizationSeriesData["ownEntry"];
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
