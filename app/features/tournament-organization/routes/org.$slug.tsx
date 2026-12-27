import { TZDate } from "@date-fns/tz";
import clsx from "clsx";
import {
	ChartNoAxesColumn,
	Link as LinkIcon,
	Lock,
	LogOut,
	SquarePen,
	Users,
} from "lucide-react";
import * as React from "react";
import { useTranslation } from "react-i18next";
import type { MetaFunction } from "react-router";
import { Link, useLoaderData } from "react-router";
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
import { useUserIntlPreference } from "~/hooks/intl/useUserIntlPreference";
import { useSearchParamPagination } from "~/hooks/useSearchParamPagination";
import { useHasPermission, useHasRole } from "~/modules/permissions/hooks";
import { databaseTimestampToDate } from "~/utils/dates";
import { invariant } from "~/utils/invariant";
import { metaTags, type SerializeFrom } from "~/utils/remix";
import type { SendouRouteHandle } from "~/utils/remix.server";
import {
	BLANK_IMAGE_URL,
	calendarEventPage,
	navIconUrl,
	smallImageUrl,
	tournamentPage,
} from "~/utils/urls";
import { action } from "../actions/org.$slug.server";
import { EventCalendar } from "../components/EventCalendar";
import { SocialLinksList } from "../components/SocialLinksList";
import {
	loader,
	type OrganizationPageLoaderData,
} from "../loaders/org.$slug.server";
import { TOURNAMENT_SERIES_EVENTS_PER_PAGE } from "../tournament-organization-constants";
import { updateIsEstablishedSchema } from "../tournament-organization-schemas";
import { tournamentOrganizationSearchParams } from "../tournament-organization-search-params";
import styles from "./org.$slug.module.css";

export { action, loader };

// lazy so the WebGL trophy renderer only loads for the few organizations with trophies
const OrgTrophyGrid = React.lazy(() =>
	import("../components/OrgTrophyGrid").then((module) => ({
		default: module.OrgTrophyGrid,
	})),
);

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

	if (data.isArchived) {
		return <ArchivedOrganization organization={data.organization} />;
	}

	return <ActiveOrganization />;
}

function useActiveOrganizationData() {
	const data = useLoaderData<typeof loader>();
	invariant(!data.isArchived, "Organization is archived");

	return data;
}

function ArchivedOrganization({
	organization,
}: {
	organization: { name: string; avatarUrl: string | null };
}) {
	const { t } = useTranslation(["org"]);
	const isAdmin = useHasRole("ADMIN");

	return (
		<Main className="stack lg items-center">
			<div className="stack md items-center text-center">
				<Avatar size="lg" url={organization.avatarUrl ?? undefined} />
				<div className="text-xl font-bold">{organization.name}</div>
				<Alert variation="INFO">{t("org:archived.notice")}</Alert>
			</div>
			{isAdmin ? (
				<FormWithConfirm
					dialogHeading={`Unarchive organization "${organization.name}"?`}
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
		<Main className="stack lg">
			<LogoHeader />
			<InfoTabs />
			{data.organization.series.length > 0 ? (
				<SeriesSelector series={data.organization.series} />
			) : null}
			{data.series ? (
				<SeriesView series={data.series} />
			) : (
				<AllTournamentsView />
			)}
		</Main>
	);
}

function LogoHeader() {
	const { t } = useTranslation(["common", "org"]);
	const data = useActiveOrganizationData();
	const user = useUser();
	const canEditOrganization = useHasPermission(data.organization, "EDIT");

	const currentMember = user
		? data.organization.members.find((m) => m.id === user.id)
		: undefined;
	const isOrgAdmin = currentMember?.role === "ADMIN";
	const isSoleAdmin =
		isOrgAdmin &&
		data.organization.members.filter((m) => m.role === "ADMIN").length === 1;

	return (
		<div className="stack horizontal md">
			<Avatar
				size="lg"
				url={data.organization.avatarUrl ?? undefined}
				loading="eager"
			/>
			<div className={clsx("stack sm", styles.logoHeaderText)}>
				<div className="text-xl font-bold">{data.organization.name}</div>
				{canEditOrganization || currentMember ? (
					<div className="stack horizontal sm items-start flex-wrap">
						{canEditOrganization ? (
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
						{isOrgAdmin ? (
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
						{currentMember ? (
							isSoleAdmin ? (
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
									fields={[
										["_action", "LEAVE_ORGANIZATION"],
										["revalidateRoot", "true"],
									]}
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
				<div className="whitespace-pre-wrap text-sm text-lighter">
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
	const canBanPlayers = useHasPermission(data.organization, "BAN");

	const hasSocials =
		data.organization.socials && data.organization.socials.length > 0;
	const hasBadges = data.organization.badges.length > 0;
	const hasTrophies = data.trophies.length > 0;
	const hasRewards = hasBadges || hasTrophies;

	return (
		<div>
			<SendouTabs keepPanelsMounted>
				<SendouTabList>
					<SendouTab id="socials" isDisabled={!hasSocials} icon={<LinkIcon />}>
						{t("org:edit.form.socialLinks.title")}
					</SendouTab>
					<SendouTab id="members" icon={<Users />}>
						{t("org:edit.form.members.title")}
					</SendouTab>
					<SendouTab
						id="rewards"
						isDisabled={!hasRewards}
						icon={<Image path={navIconUrl("trophies")} alt="" width={16} />}
					>
						{t("org:edit.form.rewards.title")}
					</SendouTab>
					{canBanPlayers && data.bannedUsers ? (
						<SendouTab
							id="banned-users"
							icon={<Lock />}
							data-testid="banned-users-tab"
						>
							{t("org:banned.title")}
						</SendouTab>
					) : null}
					{isAdmin ? (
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
				{data.bannedUsers ? (
					<SendouTabPanel id="banned-users">
						<BannedUsersList bannedUsers={data.bannedUsers} />
					</SendouTabPanel>
				) : null}
				{isAdmin ? (
					<SendouTabPanel id="admin">
						<AdminControls />
					</SendouTabPanel>
				) : null}
			</SendouTabs>
		</div>
	);
}

function RewardsPanel({
	badges,
	trophies,
}: {
	badges: OrganizationPageLoaderData["organization"]["badges"];
	trophies: OrganizationPageLoaderData["trophies"];
}) {
	const { t } = useTranslation(["org", "trophies"]);

	return (
		<div className="stack sm">
			{trophies.length > 0 ? (
				<>
					<Divider className="mt-2" smallText>
						{t("trophies:title")}
					</Divider>
					<React.Suspense fallback={null}>
						<OrgTrophyGrid trophies={trophies} />
					</React.Suspense>
				</>
			) : null}
			{badges.length > 0 ? (
				<>
					<Divider className="mt-2" smallText>
						{t("org:edit.form.badges.title")}
					</Divider>
					<BadgeDisplay badges={badges} />
				</>
			) : null}
		</div>
	);
}

function AdminControls() {
	const data = useActiveOrganizationData();

	return (
		<div className="stack sm">
			<SendouForm
				className=""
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
				<div className="text-xs text-lighter">
					Only an organization that has played a tournament can be archived
				</div>
			)}
			<FormWithConfirm
				dialogHeading={`Delete organization "${data.organization.name}"?`}
				fields={[
					["_action", "DELETE_ORGANIZATION"],
					["revalidateRoot", "true"],
				]}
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
		<div className="stack sm text-sm">
			{data.organization.members.map((member) => {
				return (
					<UserLink key={member.id} user={member} size="xs">
						<div>
							<div>{member.username}</div>
							<div className="text-lighter text-xs">
								{member.roleDisplayName ?? t(`org:roles.${member.role}`)}
							</div>
						</div>
					</UserLink>
				);
			})}
		</div>
	);
}

function AllTournamentsView() {
	const data = useActiveOrganizationData();

	return (
		<div className={styles.eventsContainer}>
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

function SeriesView({
	series,
}: {
	series: NonNullable<OrganizationPageLoaderData["series"]>;
}) {
	const { t } = useTranslation(["org"]);

	const hasLeaderboard = Boolean(series.leaderboard);

	return (
		<div className="stack md">
			<SeriesHeader series={series} />
			<div>
				<SendouTabs keepPanelsMounted>
					<SendouTabList>
						<SendouTab id="events" number={series.eventsCount}>
							{t("org:events.tabs.events")}
						</SendouTab>
						<SendouTab id="leaderboard" isDisabled={!hasLeaderboard}>
							{t("org:events.tabs.leaderboard")}
						</SendouTab>
					</SendouTabList>
					<SendouTabPanel id="events">
						<div className="stack lg">
							<EventsList showYear />
							<EventsPagination series={series} />
						</div>
					</SendouTabPanel>
					<SendouTabPanel id="leaderboard">
						{hasLeaderboard ? (
							<EventLeaderboard
								leaderboard={series.leaderboard!}
								ownEntry={series.ownEntry}
							/>
						) : null}
					</SendouTabPanel>
				</SendouTabs>
			</div>
		</div>
	);
}

function SeriesHeader({
	series,
}: {
	series: NonNullable<OrganizationPageLoaderData["series"]>;
}) {
	const { t } = useTranslation(["org"]);

	return (
		<div className="stack md">
			<div className="stack horizontal md items-center">
				{series.logoUrl ? (
					<img
						alt=""
						src={series.logoUrl}
						width={64}
						height={64}
						className="rounded-full"
					/>
				) : null}
				<div>
					<div className="stack horizontal sm items-center">
						<h2 className="text-lg">{series.name}</h2>
						{series.tentativeTier ? (
							<TierPill tier={series.tentativeTier} />
						) : null}
					</div>
					{series.established ? (
						<div className="text-lighter text-xs">
							{t("org:events.established.short")}{" "}
							<LocaleTime
								date={series.established}
								options={{ month: "numeric", year: "numeric" }}
								inline
							/>
						</div>
					) : null}
				</div>
			</div>
			<div className="text-sm whitespace-pre-wrap">{series.description}</div>
		</div>
	);
}

function SeriesSelector({
	series,
}: {
	series: OrganizationPageLoaderData["organization"]["series"];
}) {
	const { t } = useTranslation(["org"]);

	return (
		<div className="stack horizontal md flex-wrap">
			<SeriesButton>{t("org:events.all")}</SeriesButton>
			{series.map((eachSeries) => (
				<SeriesButton key={eachSeries.id} seriesId={eachSeries.id}>
					{eachSeries.name}
				</SeriesButton>
			))}
		</div>
	);
}

function SeriesButton({
	children,
	seriesId,
}: {
	children: React.ReactNode;
	seriesId?: number;
}) {
	const data = useActiveOrganizationData();

	return (
		<LinkButton
			variant="minimal"
			size="small"
			preventScrollReset
			to={tournamentOrganizationPage({
				organizationSlug: data.organization.slug,
				seriesId,
			})}
		>
			{children}
		</LinkButton>
	);
}

function EventsList({
	showYear,
	filteredByMonth,
}: {
	showYear?: boolean;
	filteredByMonth?: boolean;
}) {
	const { t } = useTranslation(["org"]);
	const data = useActiveOrganizationData();
	const { timeZone } = useUserIntlPreference();

	const startMonth = (startsAt: number) =>
		(timeZone
			? new TZDate(startsAt * 1000, timeZone)
			: databaseTimestampToDate(startsAt)
		).getMonth();

	const events = filteredByMonth
		? data.events.filter((event) => startMonth(event.startsAt) === data.month)
		: data.events;
	const pastEvents = events.filter((event) => event.startsAt < data.now);
	const upcomingEvents = events.filter((event) => event.startsAt >= data.now);

	return (
		<div className="w-full stack xs">
			{upcomingEvents.length > 0 ? (
				<SectionDivider>{t("org:events.upcoming")}</SectionDivider>
			) : null}
			<div className="stack md">
				{upcomingEvents.map((event) => (
					<EventInfo key={event.eventId} event={event} showYear={showYear} />
				))}
			</div>
			{pastEvents.length > 0 ? (
				<SectionDivider>{t("org:events.past")}</SectionDivider>
			) : null}
			<div className="stack md">
				{pastEvents.map((event) => (
					<EventInfo key={event.eventId} event={event} showYear={showYear} />
				))}
			</div>
		</div>
	);
}

function SectionDivider({ children }: { children: React.ReactNode }) {
	return <div className={styles.sectionDivider}>{children}</div>;
}

function EventInfo({
	event,
	showYear,
}: {
	event: OrganizationPageLoaderData["events"][number];
	showYear?: boolean;
}) {
	return (
		<div className="stack sm">
			<Link
				to={
					event.tournamentId
						? tournamentPage(event.tournamentId)
						: calendarEventPage(event.eventId)
				}
				className={styles.eventInfo}
			>
				{event.logoUrl ? (
					<img
						src={smallImageUrl(event.logoUrl)}
						alt={event.name}
						width={38}
						height={38}
					/>
				) : null}
				<div className={styles.eventName}>
					<div>{event.name}</div>
					<LocaleTime
						date={event.startsAt}
						options={{
							day: "numeric",
							month: "numeric",
							hour: "numeric",
							minute: "numeric",
							year: showYear ? "numeric" : undefined,
						}}
						className={styles.eventInfoTime}
					/>
				</div>
			</Link>
			<EventWinners
				tournamentWinners={event.tournamentWinners}
				eventWinners={event.eventWinners}
			/>
		</div>
	);
}

function EventWinners({
	tournamentWinners,
	eventWinners,
}: {
	tournamentWinners: OrganizationPageLoaderData["events"][number]["tournamentWinners"];
	eventWinners: OrganizationPageLoaderData["events"][number]["eventWinners"];
}) {
	const winners =
		tournamentWinners.length > 0 ? tournamentWinners : eventWinners;

	if (winners.length === 0) return null;

	return (
		<div className="stack md">
			{winners.map((winner) => (
				<div key={winner.id} className="stack xs">
					<div
						className={clsx(
							styles.eventWinnerName,
							"stack horizontal sm items-center font-semi-bold",
						)}
					>
						<Placement placement={1} size={24} />
						{winner.avatarUrl ? (
							<img
								src={smallImageUrl(winner.avatarUrl)}
								alt=""
								width={24}
								height={24}
								className="rounded-full"
							/>
						) : null}
						{winner.name}
					</div>
					<div className="stack xs horizontal">
						{winner.members.map((member) => (
							<Avatar key={member.id} user={member} size="xxs" />
						))}
					</div>
				</div>
			))}
		</div>
	);
}

function EventsPagination({
	series,
}: {
	series: NonNullable<OrganizationPageLoaderData["series"]>;
}) {
	const pagesCount = Math.ceil(
		(series.eventsCount ?? 0) / TOURNAMENT_SERIES_EVENTS_PER_PAGE,
	);
	const pagination = useSearchParamPagination({
		definition: tournamentOrganizationSearchParams,
		currentPage: series.page,
		pagesCount,
	});

	if (!series.eventsCount) return null;
	if (pagesCount <= 1) return null;

	return <Pagination {...pagination} />;
}

function EventLeaderboard({
	leaderboard,
	ownEntry,
}: {
	leaderboard: NonNullable<
		NonNullable<OrganizationPageLoaderData["series"]>["leaderboard"]
	>;
	ownEntry?: NonNullable<OrganizationPageLoaderData["series"]>["ownEntry"];
}) {
	return (
		<div className="stack md">
			{ownEntry ? (
				<>
					<ol className={styles.leaderboardList} start={ownEntry.placement}>
						<li>
							<EventLeaderboardRow entry={ownEntry.entry} />
						</li>
					</ol>
					<Divider />
				</>
			) : null}
			<ol className={styles.leaderboardList}>
				{leaderboard.map((entry) => (
					<li key={entry.user.id}>
						<EventLeaderboardRow entry={entry} />
					</li>
				))}
			</ol>
		</div>
	);
}

function EventLeaderboardRow({
	entry,
}: {
	entry: NonNullable<
		NonNullable<OrganizationPageLoaderData["series"]>["leaderboard"]
	>[number];
}) {
	return (
		<div className={styles.leaderboardListRow}>
			<UserLink user={entry.user} size="xs" className="font-semi-bold" />
			<div className="stack sm horizontal items-center text-lighter font-semi-bold">
				<span className="text-main-forced">{entry.points}p</span>{" "}
				<Placement placement={1} /> ×{entry.placements.first}
				<Placement placement={2} /> ×{entry.placements.second}
				<Placement placement={3} /> ×{entry.placements.third}
			</div>
		</div>
	);
}
