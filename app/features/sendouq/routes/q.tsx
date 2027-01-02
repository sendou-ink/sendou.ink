import { defineFileRoute } from "@solidjs/router/fs";
import { createMemo, createSignal, Show } from "solid-js";
import { Alert } from "~/components/Alert";
import { LinkButton, SendouButton } from "~/components/elements/Button";
import { SendouDialog } from "~/components/elements/Dialog";
import { SendouPopover } from "~/components/elements/Popover";
import { Flag } from "~/components/Flag";
import { FormMessage } from "~/components/FormMessage";
import { FriendCodePopover } from "~/components/FriendCodePopover";
import { Image } from "~/components/Image";
import { User, Users } from "~/components/icons/lucide";
import { LocaleTime } from "~/components/LocaleTime";
import { LocaleTimeRange } from "~/components/LocaleTimeRange";
import { LogInButtonContainer } from "~/components/layout/LogInButtonContainer";
import { Main } from "~/components/Main";
import { useUser } from "~/features/auth/core/user";
import { userSeasonsPage } from "~/features/user-page/user-page-urls";
import { useDateTimeFormat } from "~/hooks/intl/useDateTimeFormat";
import { useAutoRerender } from "~/hooks/useAutoRerender";
import { useMetaTags } from "~/hooks/useMetaTags";
import { useMutation } from "~/hooks/useMutation";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { useHasRole } from "~/modules/permissions/hooks";
import { useLocationSearchParams } from "~/modules/search-params/hooks";
import type { RouteBreadcrumb } from "~/utils/breadcrumb";
import { ogPageImage } from "~/utils/meta-tags";
import {
	LEADERBOARDS_PAGE,
	MATCH_PROFILE_PAGE,
	navIconUrl,
	SENDOUQ_INFO_PAGE,
	SENDOUQ_LOOKING_PREVIEW_PAGE,
	SENDOUQ_PAGE,
	SENDOUQ_RULES_PAGE,
	SENDOUQ_STREAMS_PAGE,
} from "~/utils/urls";
import * as mutations from "../api/q-mutations";
import * as queries from "../api/q-queries";
import { FULL_GROUP_SIZE } from "../q-constants";
import { qSearchParams } from "../q-search-params";
import styles from "./q.module.css";

export const route = defineFileRoute("/q", {
	preload: ({ location }) => {
		const { join } = qSearchParams.parse(new URLSearchParams(location.search));
		void queries.sqFrontPage(join);
	},
});

export const breadcrumb: RouteBreadcrumb = () => ({
	imgPath: navIconUrl("sendouq"),
	href: SENDOUQ_PAGE,
	type: "IMAGE",
});

type SeasonData = NonNullable<queries.SendouQFrontPageData["season"]>;

export default function QPage() {
	const { t } = useTranslation(["q"]);
	const [dialogOpen, setDialogOpen] = createSignal(true);
	const user = useUser();
	const searchParams = useLocationSearchParams(qSearchParams);
	const data = createMemo(() => queries.sqFrontPage(searchParams().join));
	const joinWithGroup = useMutation(mutations.joinQueue);
	const joinSolo = useMutation(mutations.joinQueue);
	const { formatter: joinTimeFormatter } = useDateTimeFormat({
		day: "numeric",
		month: "numeric",
		hour: "numeric",
		minute: "numeric",
	});

	useMetaTags(() => ({
		title: "SendouQ",
		description:
			"Splatoon 3 competitive ladder. Join by yourself or with your team and play ranked matches.",
		image: ogPageImage("sendouq"),
	}));

	const queueJoinStatus = () => data().queueJoinStatus;
	const canJoinQueueAt = () => {
		const status = queueJoinStatus();
		return status === "NOW" ? null : status;
	};
	const isInvitedToFullGroup = () =>
		(data().groupInvitedTo?.members.length ?? 0) >= FULL_GROUP_SIZE;
	const invitedToNotFullGroup = () => {
		const groupInvitedTo = data().groupInvitedTo;

		return groupInvitedTo && groupInvitedTo.members.length < FULL_GROUP_SIZE
			? groupInvitedTo
			: null;
	};

	return (
		<Main halfWidth class="stack lg">
			<div class="stack md">
				<Show
					when={data().season}
					fallback={
						<Show
							when={data().upcomingSeason}
							fallback={<NoUpcomingSeasonInfo />}
						>
							{(season) => <UpcomingSeasonInfo season={season()} />}
						</Show>
					}
				>
					{(season) => <ActiveSeasonInfo season={season()} />}
				</Show>
				<Clocks />
			</div>
			{data().season ? (
				<>
					{data().groupInvitedTo === null ? (
						<Alert variation="WARNING">{t("q:front.inviteCodeWrong")}</Alert>
					) : null}
					{isInvitedToFullGroup() ? (
						<Alert variation="WARNING">{t("q:front.inviteGroupFull")}</Alert>
					) : null}
					{!user()?.friendCode && invitedToNotFullGroup() ? (
						<Alert variation="WARNING">{t("q:front.noFriendCode")}</Alert>
					) : null}
					<Show
						when={queueJoinStatus() === "NOW" ? invitedToNotFullGroup() : null}
					>
						{(group) => (
							<JoinTeamDialog
								open={dialogOpen()}
								close={() => setDialogOpen(false)}
								members={group().members}
								inviteCode={searchParams().join ?? ""}
							/>
						)}
					</Show>
					{user()?.friendCode ? (
						<div class="stack md">
							<div class="stack horizontal md items-center justify-center flex-wrap mt-4 mx-auto">
								<SendouButton
									icon={<Users />}
									isDisabled={queueJoinStatus() !== "NOW"}
									isPending={joinWithGroup.pending()}
									onClick={() => void joinWithGroup({ direct: false })}
								>
									{t("q:front.actions.joinWithGroup")}
								</SendouButton>
								<SendouButton
									icon={<User />}
									variant="outlined"
									isDisabled={queueJoinStatus() !== "NOW"}
									isPending={joinSolo.pending()}
									onClick={() => void joinSolo({ direct: true })}
									testId="join-solo-button"
								>
									{t("q:front.actions.joinSolo")}
								</SendouButton>
							</div>
							<Show when={canJoinQueueAt()} fallback={<PreviewQueueButton />}>
								{(time) => (
									<div class="text-lighter text-xs text-center text-warning">
										{t("q:front.freshAccountWait", {
											time: joinTimeFormatter().format(time()),
										})}
									</div>
								)}
							</Show>
						</div>
					) : user() ? (
						<div class="stack md items-center">
							<FriendCodePopover />
							<div class="text-lighter text-xs text-center">
								{t("q:front.noFriendCodeHelp")}
							</div>
						</div>
					) : (
						<LogInButtonContainer class="stack md items-center">
							<SendouButton size="big" type="submit">
								{t("q:front.actions.logIn")}
							</SendouButton>
						</LogInButtonContainer>
					)}
				</>
			) : null}
			{user()?.friendCode ? (
				<div class="stack items-center">
					<FriendCodePopover size="small" />
				</div>
			) : null}
			<QLinks />
		</Main>
	);
}

const countries = [
	{
		id: 1,
		countryCode: "US",
		timeZone: "America/Los_Angeles",
		city: "la",
	},
	{ id: 2, countryCode: "US", timeZone: "America/New_York", city: "nyc" },
	{ id: 3, countryCode: "FR", timeZone: "Europe/Paris", city: "paris" },
	{ id: 4, countryCode: "JP", timeZone: "Asia/Tokyo", city: "tokyo" },
] as const;
function Clocks() {
	const { t } = useTranslation(["q"]);
	const now = useAutoRerender();

	return (
		<div class={styles.clocksContainer}>
			{countries.map((country) => {
				return (
					<div class={styles.clock}>
						<div class={styles.clockCountry}>
							{t(`q:front.cities.${country.city}`)}
						</div>
						<Flag countryCode={country.countryCode} />
						<LocaleTime
							date={now()}
							options={{
								timeZone: country.timeZone,
								weekday: "long",
							}}
						/>
						<LocaleTime
							date={now()}
							options={{
								timeZone: country.timeZone,
								hour: "numeric",
								minute: "numeric",
							}}
						/>
					</div>
				);
			})}
		</div>
	);
}

function JoinTeamDialog(props: {
	open: boolean;
	close: () => void;
	members: {
		username: string;
	}[];
	inviteCode: string;
}) {
	const { t, i18n } = useTranslation(["q"]);
	const joinGroup = useMutation(mutations.joinGroup);

	return (
		<SendouDialog
			isOpen={props.open}
			onClose={props.close}
			isDismissable
			class="text-center"
			heading={t("q:front.join.header", {
				members: new Intl.ListFormat(i18n.language).format(
					props.members.map((m) => m.username),
				),
			})}
		>
			<div class="stack horizontal justify-center md mt-6 flex-wrap">
				<SendouButton
					isPending={joinGroup.pending()}
					onClick={() => void joinGroup(props.inviteCode)}
				>
					{t("q:front.join.joinAction")}
				</SendouButton>
				<FormMessage type="info">
					{t("q:front.join.friendSuggestion")}
				</FormMessage>
			</div>
		</SendouDialog>
	);
}

function ActiveSeasonInfo(props: { season: SeasonData }) {
	const { t } = useTranslation(["q"]);

	const dateOptions: Intl.DateTimeFormatOptions = {
		month: "numeric",
		day: "numeric",
		hour: "numeric",
		minute: "numeric",
	};

	return (
		<div class="text-lighter text-xs text-center">
			{t("q:front.seasonOpen", { nth: props.season.nth })}{" "}
			<b>
				<LocaleTimeRange
					from={props.season.starts}
					to={props.season.ends}
					options={dateOptions}
					inline
				/>
			</b>
		</div>
	);
}

function QLinks() {
	const { t } = useTranslation(["q"]);
	const user = useUser();

	return (
		<div class="stack sm">
			<QLink
				navIcon="articles"
				url={SENDOUQ_INFO_PAGE}
				title={t("q:front.nav.info.title")}
				subText={t("q:front.nav.info.description")}
			/>
			{user() ? (
				<QLink
					navIcon="settings"
					url={MATCH_PROFILE_PAGE}
					title={t("q:front.nav.settings.title")}
					subText={t("q:front.nav.settings.description")}
				/>
			) : null}
			<QLink
				navIcon="vods"
				url={SENDOUQ_STREAMS_PAGE}
				title={t("q:front.nav.streams.title")}
				subText={t("q:front.nav.streams.description")}
			/>
			<QLink
				navIcon="leaderboards"
				url={LEADERBOARDS_PAGE}
				title={t("q:front.nav.leaderboards.title")}
				subText={t("q:front.nav.leaderboards.description")}
			/>
			<Show when={user()}>
				{(loggedInUser) => (
					<QLink
						navIcon="u"
						url={userSeasonsPage({ user: loggedInUser() })}
						title={t("q:front.nav.mySeason.title")}
						subText={t("q:front.nav.mySeason.description")}
					/>
				)}
			</Show>
			<QLink
				navIcon="articles"
				url={SENDOUQ_RULES_PAGE}
				title={t("q:front.nav.rules.title")}
				subText={t("q:front.nav.rules.description")}
			/>
		</div>
	);
}

function QLink(props: {
	url: string;
	navIcon: string;
	title: string;
	subText: string;
}) {
	return (
		<a href={props.url} class={styles.frontPageLink}>
			<Image path={navIconUrl(props.navIcon)} alt="" width={32} />
			<div>
				{props.title}
				<div class={styles.linkSubText}>{props.subText}</div>
			</div>
		</a>
	);
}

function UpcomingSeasonInfo(props: { season: SeasonData }) {
	const { t } = useTranslation(["q"]);
	const { formatter } = useDateTimeFormat({
		month: "numeric",
		day: "numeric",
		hour: "numeric",
		minute: "numeric",
	});

	return (
		<div class="font-semi-bold text-center text-sm">
			{t("q:front.upcomingSeason.header")}
			<br />
			{t("q:front.upcomingSeason.date", {
				nth: props.season.nth,
				date: formatter().format(props.season.starts) ?? "",
			})}
		</div>
	);
}

function NoUpcomingSeasonInfo() {
	const { t } = useTranslation(["q"]);

	return (
		<div class="font-semi-bold text-center text-sm">
			{t("q:front.upcomingSeason.header")}
			<br />
			{t("q:front.noUpcomingSeason")}
		</div>
	);
}

function PreviewQueueButton() {
	const isSupporter = useHasRole("SUPPORTER");
	const { t } = useTranslation(["q"]);

	return (
		<Show
			when={isSupporter()}
			fallback={
				<SendouPopover
					trigger={
						<SendouButton class="mx-auto text-xs" variant="minimal">
							{t("q:front.preview")}
						</SendouButton>
					}
				>
					{t("q:front.preview.explanation")}
				</SendouPopover>
			}
		>
			<LinkButton
				to={SENDOUQ_LOOKING_PREVIEW_PAGE}
				variant="minimal"
				size="small"
			>
				{t("q:front.preview")}
			</LinkButton>
		</Show>
	);
}
