import type { JSX } from "@solidjs/web";
import {
	createEffect,
	createMemo,
	createSignal,
	For,
	Loading,
	lazy,
	Match,
	Show,
	Switch,
} from "solid-js";
import { Avatar } from "~/components/Avatar";
import { ExpandableText } from "~/components/ExpandableText";
import { LinkButton, SendouButton } from "~/components/elements/Button";
import { SendouDialog } from "~/components/elements/Dialog";
import { SendouPopover } from "~/components/elements/Popover";
import { FormWithConfirm } from "~/components/FormWithConfirm";
import { ModeImage } from "~/components/Image";
import {
	Check,
	Download,
	EyeOff,
	MessageCircleMore,
	Trash,
	Upload,
	Users,
} from "~/components/icons/lucide";
import { LocaleTime } from "~/components/LocaleTime";
import { TimePopover } from "~/components/TimePopover";
import { useUser } from "~/features/auth/core/user";
import {
	UserCard,
	useUserCardData,
} from "~/features/user-card/components/UserCard";
import { useDateTimeFormat } from "~/hooks/intl/useDateTimeFormat";
import { useFormatDistanceToNow } from "~/hooks/intl/useFormatDistanceToNow";
import { useMutation } from "~/hooks/useMutation";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { ModeShort } from "~/modules/in-game-lists/types";
import { useSearchParam } from "~/modules/search-params/hooks";
import { databaseTimestampToDate } from "~/utils/dates";
import { scrimPage, tournamentRegisterPage } from "~/utils/urls";
import * as mutations from "../api/scrim-post-mutations";
import { scrimsSearchParams } from "../scrims-search-params";
import type { ScrimPost, ScrimPostRequest } from "../scrims-types";
import { formatFlexTimeDisplay } from "../scrims-utils";
import { ScrimFitStripe } from "./ScrimAvailability";
import styles from "./ScrimCard.module.css";

const ScrimRequestModal = lazy(() => import("./ScrimRequestModal"), {
	export: "ScrimRequestModal",
});

type ScrimPostCardAction = "DELETE" | "REQUEST" | "VIEW_REQUEST" | "CONTACT";

interface ScrimPostCardProps {
	post: ScrimPost;
	action?: ScrimPostCardAction;
	isFilteredOut?: boolean;
	autoScrollIntoView?: boolean;
}

export function ScrimPostCard(props: ScrimPostCardProps) {
	const { t } = useTranslation(["scrims"]);
	let card: HTMLDivElement | undefined;
	const [, setPendingRequestPostId] = useSearchParam(
		scrimsSearchParams,
		"pendingRequestPostId",
	);

	const owner = () =>
		props.post.users.find((user) => user.isOwner) ?? props.post.users[0];
	const isPickup = () => !props.post.team?.name;
	const teamName = () => props.post.team?.name ?? owner().username;

	const flexTimeDisplay = () =>
		props.post.rangeEndsAt
			? formatFlexTimeDisplay(props.post.startsAt, props.post.rangeEndsAt)
			: null;

	// a memo so the effect only runs when it flips, not on every revalidation of the post
	const autoScrollIntoView = createMemo(() =>
		Boolean(props.autoScrollIntoView),
	);

	createEffect(autoScrollIntoView, (shouldScroll) => {
		if (!shouldScroll) return;

		// deferred so it runs after the router's scroll to top
		const timeout = setTimeout(() => {
			card?.scrollIntoView({ behavior: "smooth", block: "center" });
			setPendingRequestPostId(null);
		}, 0);

		return () => clearTimeout(timeout);
	});

	return (
		<div class={styles.card} ref={card} data-testid="scrim-post-card">
			<div class={styles.header}>
				<div class={styles.avatarContainer}>
					<ScrimTeamAvatar
						teamAvatarUrl={props.post.team?.avatarUrl}
						teamName={teamName()}
						owner={owner()}
					/>
				</div>
				<h3 class={styles.teamName}>
					{isPickup() ? (
						<>
							<span class={styles.pickupLabel}>{t("scrims:pickupBy")}</span>
							<span>{owner().username}</span>
						</>
					) : (
						teamName()
					)}
				</h3>
				<div class={styles.rightIconsContainer}>
					{props.post.isPrivate ? <ScrimVisibilityPopover /> : null}
					<ScrimTeamMembersPopover users={props.post.users} />
				</div>
			</div>

			<div class={styles.infoRow}>
				<ScrimInfoItem label="Start">
					<ScrimStartTimeDisplay
						isScheduledForFuture={props.post.isScheduledForFuture}
						startTimestamp={props.post.startsAt}
						createdAtTimestamp={props.post.createdAt}
						canceled={props.post.canceled}
					/>
				</ScrimInfoItem>

				{flexTimeDisplay() ? (
					<ScrimInfoItem label="Flex">{flexTimeDisplay()}</ScrimInfoItem>
				) : null}
				<Show when={props.post.divs}>
					{(divs) => (
						<ScrimInfoItem label="Div">
							{divs().max === divs().min
								? divs().max
								: `${divs().min}-${divs().max}`}
						</ScrimInfoItem>
					)}
				</Show>

				{props.post.maps || props.post.mapsTournament ? (
					<ScrimInfoItem label="Modes">
						<Show
							when={props.post.mapsTournament}
							fallback={
								<For each={getModesList(props.post.maps!)}>
									{(mode) => <ModeImage mode={mode} size={18} />}
								</For>
							}
						>
							{(tournament) => (
								<ScrimTournamentPopover tournament={tournament()} />
							)}
						</Show>
					</ScrimInfoItem>
				) : null}
			</div>

			{props.post.text ? (
				<ExpandableText text={props.post.text} class={styles.textContent} />
			) : null}

			<div class={styles.bottom}>
				{props.action === "REQUEST" || props.action === "VIEW_REQUEST" ? (
					<ScrimFitStripe post={props.post} />
				) : null}

				<div
					class={[
						styles.footer,
						{ [styles.filteredFooter]: props.isFilteredOut },
					]}
				>
					<Show when={props.action} keyed>
						{(action) => (
							<ScrimActionButtons action={action} post={props.post} />
						)}
					</Show>
				</div>
			</div>
		</div>
	);
}

function getModesList(maps: string): ModeShort[] {
	if (maps === "SZ") {
		return ["SZ"];
	}
	if (maps === "RANKED") {
		return ["SZ", "TC", "RM", "CB"];
	}
	return ["TW", "SZ", "TC", "RM", "CB"];
}

function ScrimTeamAvatar(props: {
	teamAvatarUrl: string | null | undefined;
	teamName: string;
	owner: ScrimPost["users"][number];
}) {
	const cardData = useUserCardData(() => props.owner.id);

	return (
		<Show
			when={props.teamAvatarUrl}
			fallback={
				<UserCard userId={props.owner.id} withMutualFriends>
					<Avatar
						size="xs"
						user={props.owner}
						alt={props.owner.username}
						sentiment={cardData()?.privateNote?.sentiment}
						withStatus
					/>
				</UserCard>
			}
		>
			{(url) => <Avatar size="xs" url={url()} alt={props.teamName} />}
		</Show>
	);
}

function ScrimVisibilityPopover() {
	const { t } = useTranslation(["scrims"]);
	return (
		<SendouPopover
			trigger={
				<SendouButton
					variant="minimal"
					icon={<EyeOff class={styles.usersIcon} />}
					data-testid="limited-visibility-popover"
				/>
			}
		>
			{t("scrims:limitedVisibility")}
		</SendouPopover>
	);
}

function ScrimTeamMembersPopover(props: { users: ScrimPost["users"] }) {
	return (
		<SendouPopover
			trigger={
				<SendouButton
					variant="minimal"
					icon={<Users class={styles.usersIcon} />}
				/>
			}
		>
			<div class="stack md">
				<For each={props.users} keyed={(user) => user.id}>
					{(user) => <ScrimTeamMemberRow user={user()} />}
				</For>
			</div>
		</SendouPopover>
	);
}

function ScrimTeamMemberRow(props: { user: ScrimPost["users"][number] }) {
	const cardData = useUserCardData(() => props.user.id);

	return (
		<UserCard userId={props.user.id} withMutualFriends>
			<span class={[styles.teamMember, "stack horizontal sm items-center"]}>
				<Avatar
					size="xxs"
					user={props.user}
					sentiment={cardData()?.privateNote?.sentiment}
					withStatus
				/>
				<span class="truncate">{props.user.username}</span>
			</span>
		</UserCard>
	);
}

function ScrimRequestMembersList(props: { users: ScrimPost["users"] }) {
	const { t } = useTranslation(["scrims"]);

	const sortedUsers = () =>
		[...props.users].sort((a, b) => Number(b.isOwner) - Number(a.isOwner));

	return (
		<div class="stack md">
			<For each={sortedUsers()} keyed={(user) => user.id}>
				{(user) => (
					<ScrimRequestMemberRow user={user()}>
						{user().isOwner ? (
							<div class="text-lighter text-xs">
								{t("scrims:cancelRequestModal.requester")}
							</div>
						) : null}
					</ScrimRequestMemberRow>
				)}
			</For>
		</div>
	);
}

function ScrimRequestMemberRow(props: {
	user: ScrimPost["users"][number];
	children?: JSX.Element;
}) {
	const cardData = useUserCardData(() => props.user.id);

	return (
		<UserCard userId={props.user.id} withMutualFriends>
			<span class="stack horizontal sm items-center">
				<Avatar
					size="xs"
					user={props.user}
					sentiment={cardData()?.privateNote?.sentiment}
					withStatus
				/>
				<span>
					{props.user.username}
					{props.children}
				</span>
			</span>
		</UserCard>
	);
}

function ScrimTournamentPopover(props: {
	tournament: NonNullable<ScrimPost["mapsTournament"]>;
}) {
	return (
		<SendouPopover
			trigger={
				<SendouButton
					variant="minimal"
					class={styles.tournamentPopoverTrigger}
					data-testid="tournament-popover-trigger"
				>
					<Avatar
						size="xxxsm"
						url={props.tournament.avatarUrl}
						alt={props.tournament.name}
					/>
				</SendouButton>
			}
		>
			<div class="stack sm text-center">
				<a
					href={`${tournamentRegisterPage(props.tournament.id)}?tab=description`}
					class="text-theme text-xxs"
				>
					{props.tournament.name}
				</a>
			</div>
		</SendouPopover>
	);
}

function ScrimStartTimeDisplay(props: {
	isScheduledForFuture: boolean;
	startTimestamp: number;
	createdAtTimestamp: number;
	canceled: ScrimPost["canceled"];
}) {
	const { t } = useTranslation(["scrims"]);
	const formatDistanceToNow = useFormatDistanceToNow();

	const timePopoverFooterText = () =>
		t("scrims:postModal.footer", {
			time: formatDistanceToNow(props.createdAtTimestamp, { addSuffix: true }),
		});

	const timeDisplay = () => (
		<TimePopover
			date={props.startTimestamp}
			options={{
				hour: "numeric",
				minute: "numeric",
			}}
			underline={false}
			footerText={timePopoverFooterText()}
		/>
	);

	return (
		<Show
			when={props.isScheduledForFuture}
			fallback={
				props.canceled ? (
					<div class={styles.canceledContainer}>
						<span class={styles.strikethrough}>{t("scrims:now")}</span>
						<span class={styles.canceledLabel}>Canceled</span>
					</div>
				) : (
					t("scrims:now")
				)
			}
		>
			{props.canceled ? (
				<div class={styles.canceledContainer}>
					<span class={styles.strikethrough}>{timeDisplay()}</span>
					<span class={styles.canceledLabel}>Canceled</span>
				</div>
			) : (
				timeDisplay()
			)}
		</Show>
	);
}

function ScrimInfoItem(props: { label: string; children: JSX.Element }) {
	return (
		<div class={styles.infoItem}>
			<div class={styles.infoLabel}>{props.label}</div>
			<div class={styles.infoValue}>{props.children}</div>
		</div>
	);
}

function ScrimActionButtons(props: {
	action: ScrimPostCardAction;
	post: ScrimPost;
}) {
	const { t } = useTranslation(["scrims", "common"]);
	const user = useUser();
	const [isRequestModalOpen, setIsRequestModalOpen] = createSignal(false);
	const [isViewRequestModalOpen, setIsViewRequestModalOpen] =
		createSignal(false);
	const deletePost = useMutation(mutations.deletePost);
	const cancelRequest = useMutation(mutations.cancelRequest);

	const userRequest = () =>
		props.post.requests.find((request) =>
			request.users.some((rUser) => user()?.id === rUser.id),
		);

	return (
		<Switch
			fallback={
				<FormWithConfirm
					dialogHeading={t("scrims:deleteModal.title")}
					submitButtonText={t("common:actions.delete")}
					onConfirm={() => void deletePost(props.post.id)}
				>
					<SendouButton
						size="small"
						variant="destructive"
						icon={<Trash />}
						isPending={deletePost.pending()}
					>
						{t("common:actions.delete")}
					</SendouButton>
				</FormWithConfirm>
			}
		>
			<Match when={props.action === "REQUEST"}>
				<SendouButton
					size="small"
					onClick={() => setIsRequestModalOpen(true)}
					onPointerEnter={() => void ScrimRequestModal.preload()}
					icon={<Upload />}
					data-testid="request-scrim-button"
				>
					{t("scrims:actions.request")}
				</SendouButton>
				{isRequestModalOpen() ? (
					<Loading>
						<ScrimRequestModal
							post={props.post}
							close={() => setIsRequestModalOpen(false)}
						/>
					</Loading>
				) : null}
			</Match>
			<Match when={props.action === "VIEW_REQUEST"}>
				<SendouButton
					size="small"
					onClick={() => setIsViewRequestModalOpen(true)}
					variant="outlined"
					icon={<Download />}
					data-testid="view-request-button"
				>
					{t("scrims:actions.viewRequest")}
				</SendouButton>
				<Show when={isViewRequestModalOpen() ? userRequest() : undefined}>
					{(request) => (
						<SendouDialog
							heading={t("scrims:cancelRequestModal.title")}
							onClose={() => setIsViewRequestModalOpen(false)}
						>
							<div class="stack md">
								<ScrimRequestMembersList users={request().users} />
								{request().message ? (
									<div>
										<div class="text-sm font-semi-bold mb-1">
											{t("scrims:requestModal.message.label")}
										</div>
										<div class="text-lighter">{request().message}</div>
									</div>
								) : null}
								<Show when={request().startsAt}>
									{(startsAt) => (
										<div>
											<div class="text-sm font-semi-bold mb-1">
												{t("scrims:requestModal.at.label")}
											</div>
											<LocaleTime
												date={startsAt()}
												options={{
													hour: "numeric",
													minute: "2-digit",
													day: "numeric",
													month: "numeric",
												}}
												class="text-lighter"
											/>
										</div>
									)}
								</Show>
								<SendouButton
									variant="destructive"
									icon={<Trash />}
									isPending={cancelRequest.pending()}
									onClick={() => void cancelRequest(request().id)}
								>
									{t("common:actions.cancel")}
								</SendouButton>
							</div>
						</SendouDialog>
					)}
				</Show>
			</Match>
			<Match when={props.action === "CONTACT"}>
				<LinkButton
					to={scrimPage(props.post.id)}
					size="small"
					icon={<MessageCircleMore />}
				>
					{t("scrims:actions.contact")}
				</LinkButton>
			</Match>
		</Switch>
	);
}

interface ScrimRequestCardProps {
	request: ScrimPostRequest;
	postStartTime: number;
	canAccept: boolean;
	showFooter?: boolean;
}

export function ScrimRequestCard(props: ScrimRequestCardProps) {
	const { t } = useTranslation(["scrims", "common"]);
	const { formatter: timeFormatter } = useDateTimeFormat({
		hour: "numeric",
		minute: "2-digit",
	});
	const acceptRequest = useMutation(mutations.acceptRequest);

	const owner = () =>
		props.request.users.find((user) => user.isOwner) ?? props.request.users[0];
	const isPickup = () => !props.request.team?.name;
	const teamName = () => props.request.team?.name ?? owner().username;

	const confirmForText = () =>
		t("scrims:acceptModal.confirmFor", {
			time:
				timeFormatter().format(
					databaseTimestampToDate(
						props.request.startsAt ?? props.postStartTime,
					),
				) ?? "",
		});

	return (
		<div
			class={[styles.card, styles.requestCard]}
			data-testid="scrim-request-card"
		>
			<div class={styles.header}>
				<div class={styles.avatarContainer}>
					<ScrimTeamAvatar
						teamAvatarUrl={props.request.team?.avatarUrl}
						teamName={teamName()}
						owner={owner()}
					/>
				</div>
				<h3 class={styles.teamName}>
					{isPickup() ? (
						<>
							<span class={styles.pickupLabel}>{t("scrims:pickupBy")}</span>
							<span>{owner().username}</span>
						</>
					) : (
						teamName()
					)}
				</h3>
				<div class={styles.rightIconsContainer}>
					<ScrimTeamMembersPopover users={props.request.users} />
				</div>
			</div>

			{props.request.message ? (
				<ExpandableText
					text={props.request.message}
					class={styles.textContent}
				/>
			) : null}

			{(props.showFooter ?? true) ? (
				<div class={[styles.footer, styles.requestFooter]}>
					{props.canAccept ? (
						<FormWithConfirm
							dialogHeading={t("scrims:acceptModal.title", {
								groupName: teamName(),
							})}
							description={t("scrims:autoCancelInfo")}
							onConfirm={() => void acceptRequest(props.request.id)}
							submitButtonVariant="primary"
							submitButtonText={t("common:actions.confirm")}
						>
							<SendouButton
								size="small"
								icon={<Check />}
								isPending={acceptRequest.pending()}
								data-testid="confirm-modal-trigger-button"
							>
								{confirmForText()}
							</SendouButton>
						</FormWithConfirm>
					) : (
						<SendouPopover
							trigger={
								<SendouButton size="small">{confirmForText()}</SendouButton>
							}
						>
							{t("scrims:acceptModal.prevented")}
						</SendouPopover>
					)}
				</div>
			) : null}
		</div>
	);
}
