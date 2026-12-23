import { dynamic, type JSX } from "@solidjs/web";
import { createSignal, For, Match, Show, Switch } from "solid-js";
import { Avatar } from "~/components/Avatar";
import { SendouButton } from "~/components/elements/Button";
import { SendouDialog } from "~/components/elements/Dialog";
import { SendouMenu, SendouMenuItem } from "~/components/elements/Menu";
import { FormWithConfirm } from "~/components/FormWithConfirm";
import {
	ArrowDownToLine,
	ArrowUpFromLine,
	Ban,
	Check,
	CircleAlert,
	CircleCheck,
	CircleX,
	Heart,
	type LucideIcon,
	MoreHorizontal,
	RotateCcw,
	UserCheck,
	UserMinus,
	UserPlus,
	X,
	Zap,
} from "~/components/icons/lucide";
import { LocaleTime } from "~/components/LocaleTime";
import { UserLink } from "~/components/UserLink";
import { useUser } from "~/features/auth/core/user";
import { SendouForm } from "~/form/SendouForm";
import { useKeyedMutation, useMutation } from "~/hooks/useMutation";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { useHasPermission, useHasRole } from "~/modules/permissions/hooks";
import { tournamentMatchPage } from "~/utils/urls";
import * as mutations from "../api/helpdesk-mutations";
import type { HelpdeskPostFact } from "../core/HelpdeskCategory";
import type { OneClickCheck, TeamMatch } from "../core/TournamentHelpdesk";
import type { HelpdeskPostDetailData } from "../HelpdeskPostDetail.server";
import {
	HELPDESK_POST,
	type HelpdeskHandlerAction,
} from "../helpdesk-constants";
import { addParticipantSchema } from "../helpdesk-schemas";
import { HelpdeskAddPostImages } from "./HelpdeskAddPostImages";
import { HelpdeskCategoryIcon } from "./HelpdeskCategoryIcon";
import { HelpdeskConversation } from "./HelpdeskConversation";
import { HelpdeskNotificationsPrompt } from "./HelpdeskNotificationsPrompt";
import styles from "./HelpdeskPostDetail.module.css";
import { HelpdeskPostImages } from "./HelpdeskPostImages";
import { HelpdeskPostStatusBadge } from "./HelpdeskPostStatusBadge";

const HANDLER_ACTION_ICONS: Record<HelpdeskHandlerAction, LucideIcon> = {
	ASSIGN_TO_ME: UserCheck,
	UNASSIGN: UserMinus,
	RESOLVE: Check,
	RESOLVE_AND_REVOKE_HELPDESK: Ban,
	REVOKE_HELPDESK: Ban,
	REOPEN: RotateCcw,
	ADD_PARTICIPANT: UserPlus,
	ESCALATE: ArrowUpFromLine,
	DEESCALATE: ArrowDownToLine,
};

/** The handler actions done in one press, without filling anything in. */
type PressableAction = Exclude<HelpdeskHandlerAction, "ADD_PARTICIPANT">;

/** Handler actions shown as their own button, the first one offered: the rest go in the menu next to it. */
const PRIMARY_HANDLER_ACTIONS = ["RESOLVE", "REOPEN"] as const;

const REVOKE_ACTIONS: HelpdeskHandlerAction[] = [
	"RESOLVE_AND_REVOKE_HELPDESK",
	"REVOKE_HELPDESK",
];

const CHECK_ICONS: Record<OneClickCheck["status"], LucideIcon> = {
	OK: CircleCheck,
	WARNING: CircleAlert,
	BLOCKER: CircleX,
};

const DATE_OPTIONS = {
	day: "numeric",
	month: "short",
	year: "numeric",
	hour: "numeric",
	minute: "numeric",
} as const;

/** A helpdesk post with its conversation: what its requester sees, and for a handler also what they can do to it. */
export function HelpdeskPostDetail(props: {
	detail: HelpdeskPostDetailData;
	/** Whether the page has it mounted but hidden, see `HelpdeskConversation`. */
	isOutOfSight?: boolean;
}) {
	const { t } = useTranslation(["helpdesk"]);
	const user = useUser();
	const post = () => props.detail.post;
	const isRequester = () => post().author.id === user()?.id;
	const hasCancelPermission = useHasPermission(post, "CANCEL");
	// the admin holds every permission, but canceling is the requester's alone
	const canCancel = () => hasCancelPermission() && isRequester();
	const canHandle = useHasPermission(post, "HANDLE");
	const canAnswer = useHasPermission(post, "ANSWER");
	const hasAddImagesPermission = useHasPermission(post, "ADD_IMAGES");
	// like canceling, adding images is the requesters', not the handlers' who hold the permission too
	const canAddImages = () =>
		hasAddImagesPermission() &&
		(isRequester() || !canHandle()) &&
		post().images.length < HELPDESK_POST.IMAGES_MAX_COUNT;
	const cancelPost = useMutation(mutations.cancelPost);
	const isSupporter = useHasRole("SUPPORTER");
	const hasSupporterPriority = () =>
		isSupporter() &&
		isRequester() &&
		post().tournamentId === null &&
		post().status !== "RESOLVED";

	return (
		<div class={styles.detail}>
			{isRequester() && post().status !== "RESOLVED" ? (
				<HelpdeskNotificationsPrompt />
			) : null}
			<article class={styles.post}>
				<header class={styles.header}>
					<HelpdeskCategoryIcon category={post().category} />
					<h2 class={styles.title}>
						{t(`helpdesk:categories.${post().category}.name`)}
					</h2>
					<div class={styles.badges}>
						{post().isEscalated ? (
							<span class={styles.escalated}>
								<ArrowUpFromLine size={14} aria-hidden="true" />
								{t("helpdesk:post.escalated")}
							</span>
						) : null}
						{hasSupporterPriority() ? (
							<span
								class={styles.priority}
								title={t("helpdesk:supporterPriority")}
								data-testid="helpdesk-supporter-priority"
							>
								<Heart size={14} fill="currentColor" aria-hidden="true" />
								{t("helpdesk:post.priority")}
							</span>
						) : null}
						<HelpdeskPostStatusBadge
							status={post().status}
							outcome={post().outcome}
							isTournament={post().tournamentId !== null}
						/>
					</div>
				</header>
				{canHandle() ? (
					<HandlerBar detail={props.detail} />
				) : post().status === "ASSIGNED" && post().assignedUser ? (
					<div class={styles.handledBy}>
						{t("helpdesk:post.handledBy", {
							user: post().assignedUser?.username,
						})}
					</div>
				) : null}
				<dl class={styles.facts}>
					{!isRequester() ? (
						<Fact label={t("helpdesk:post.requestedBy")}>
							<span class={styles.requester}>
								<UserLink user={post().author} />
								{post().authorBanStatus !== "NOT_BANNED" ? (
									<span
										class={styles.authorBanned}
										data-testid="helpdesk-author-banned"
									>
										<Ban size={14} aria-hidden="true" />
										{post().authorBanStatus === "HELPDESK_REVOKED"
											? t("helpdesk:post.authorHelpdeskRevoked")
											: t("helpdesk:post.authorBanned")}
									</span>
								) : null}
							</span>
						</Fact>
					) : null}
					{post().addedUsers.length > 0 ? (
						<AddedUsersFact detail={props.detail} />
					) : null}
					{props.detail.banAppeal ? (
						<BanFacts ban={props.detail.banAppeal} />
					) : null}
					{props.detail.tournament?.team ? (
						<Fact label={t("helpdesk:post.team")}>
							{t("helpdesk:post.teamRoster", {
								team: props.detail.tournament.team.name,
								count: props.detail.tournament.team.memberCount,
								max: props.detail.tournament.team.maxMembers,
							})}
						</Fact>
					) : null}
					{post().tournamentId !== null &&
					props.detail.tournament?.currentMatch ? (
						<Fact label={t("helpdesk:post.currentMatch")}>
							<MatchLink
								tournamentId={post().tournamentId ?? 0}
								match={props.detail.tournament.currentMatch}
							/>
						</Fact>
					) : null}
					<For each={props.detail.facts} keyed={(fact) => fact.label}>
						{(fact) => <PostFact fact={fact()} detail={props.detail} />}
					</For>
					{post().message ? (
						<Fact label={t("helpdesk:post.message")}>
							<span class={styles.message}>{post().message}</span>
						</Fact>
					) : null}
					{post().images.length > 0 || canAddImages() ? (
						<Fact label={t("helpdesk:post.images")}>
							<HelpdeskPostImages images={post().images}>
								{canAddImages() ? (
									<HelpdeskAddPostImages
										postId={post().id}
										maxCount={
											HELPDESK_POST.IMAGES_MAX_COUNT - post().images.length
										}
									/>
								) : null}
							</HelpdeskPostImages>
						</Fact>
					) : null}
					<Fact label={t("helpdesk:post.opened")}>
						<LocaleTime date={post().createdAt} options={DATE_OPTIONS} inline />
					</Fact>
				</dl>
			</article>
			{props.detail.threadRoomId !== null ? (
				<HelpdeskConversation
					postId={post().id}
					threadRoomId={props.detail.threadRoomId}
					notesRoomId={props.detail.notesRoomId}
					requesterUsername={post().author.username}
					canHandle={canHandle()}
					canAnswer={canAnswer()}
					isResolved={post().status === "RESOLVED"}
					isOutOfSight={props.isOutOfSight}
				/>
			) : null}
			{canCancel() ? (
				<FormWithConfirm
					dialogHeading={t("helpdesk:post.cancel.confirm")}
					description={t("helpdesk:post.cancel.description")}
					submitButtonText={t("helpdesk:post.cancel")}
					submitButtonVariant="destructive"
					onConfirm={() => cancelPost(post().id)}
				>
					<SendouButton
						variant="minimal-destructive"
						size="small"
						class="self-center"
						testId="helpdesk-cancel-button"
					>
						{t("helpdesk:post.cancel")}
					</SendouButton>
				</FormWithConfirm>
			) : null}
		</div>
	);
}

function HandlerBar(props: { detail: HelpdeskPostDetailData }) {
	const { t } = useTranslation(["helpdesk"]);
	const user = useUser();
	const post = () => props.detail.post;
	const canAnswer = useHasPermission(post, "ANSWER");
	// here rather than next to their buttons, which can be gone once the refreshed post is shown
	const handlerActions = useHandlerActions(() => post().id);
	const runOneClickAction = useMutation(mutations.runOneClickAction);
	const oneClickChecks = () =>
		props.detail.oneClickAction
			? (props.detail.tournament?.oneClickChecks ?? [])
			: [];

	const primaryAction = () =>
		PRIMARY_HANDLER_ACTIONS.find((action) =>
			props.detail.handlerActions.includes(action),
		);
	const menuActions = () =>
		props.detail.handlerActions.filter(
			(action) =>
				action !== primaryAction() ||
				(action === "RESOLVE" && props.detail.oneClickAction !== null),
		);

	return (
		<div class={styles.handlerBar} data-testid="helpdesk-handler-bar">
			<div class={styles.handlerRow}>
				<span class={styles.assignee} data-testid="helpdesk-assignee">
					{post().assignedUser ? (
						<>
							{t("helpdesk:handler.assignedTo")}
							<Avatar user={post().assignedUser ?? undefined} size="xxxs" />
							<strong>
								{post().assignedUser?.id === user()?.id
									? t("helpdesk:handler.you")
									: post().assignedUser?.username}
							</strong>
						</>
					) : (
						t("helpdesk:handler.unassigned")
					)}
				</span>
				<div class={styles.buttons}>
					<Switch>
						<Match
							when={
								primaryAction() === "RESOLVE"
									? props.detail.oneClickAction
									: null
							}
						>
							{(oneClickAction) => (
								<SendouButton
									class={styles.primaryButton}
									size="small"
									variant="outlined-success"
									icon={<Zap />}
									isDisabled={oneClickChecks().some(
										(check) => check.status === "BLOCKER",
									)}
									isPending={runOneClickAction.pending()}
									onClick={() => runOneClickAction(post().id)}
									testId="helpdesk-one-click-button"
								>
									{t(`helpdesk:oneClick.action.${oneClickAction()}`)}
								</SendouButton>
							)}
						</Match>
						<Match when={primaryAction()}>
							{(action) => (
								<SendouButton
									class={styles.primaryButton}
									size="small"
									icon={<HandlerActionIcon action={action()} />}
									variant={
										action() === "RESOLVE" ? "outlined-success" : "outlined"
									}
									isPending={handlerActions.isPending(action())}
									onClick={() => handlerActions.run(action())}
									testId={handlerActionTestId(action())}
								>
									{t(`helpdesk:handler.actions.${action()}`)}
								</SendouButton>
							)}
						</Match>
					</Switch>
					{menuActions().length > 0 ? (
						<HandlerActionsMenu
							postId={post().id}
							actions={menuActions()}
							hasOneClickAction={props.detail.oneClickAction !== null}
							requesterUsername={post().author.username}
							onAction={handlerActions.run}
						/>
					) : null}
				</div>
			</div>
			{!canAnswer() ? (
				<p class={styles.adminOnly} data-testid="helpdesk-admin-only">
					{t("helpdesk:handler.adminOnly")}
				</p>
			) : null}
			{oneClickChecks().length > 0 ? (
				<OneClickChecks checks={oneClickChecks()} />
			) : null}
		</div>
	);
}

/** Runs the handler actions on the post, telling for each whether it is in flight. */
function useHandlerActions(postId: () => number) {
	const assignPost = useMutation(mutations.assignPost);
	const unassignPost = useMutation(mutations.unassignPost);
	const resolvePost = useMutation(mutations.resolvePost);
	const resolvePostAndRevokeHelpdesk = useMutation(
		mutations.resolvePostAndRevokeHelpdesk,
	);
	const revokeHelpdesk = useMutation(mutations.revokeHelpdesk);
	const reopenPost = useMutation(mutations.reopenPost);
	const setPostEscalated = useMutation(mutations.setPostEscalated);

	const run = (action: PressableAction) => {
		switch (action) {
			case "ASSIGN_TO_ME":
				return assignPost(postId());
			case "UNASSIGN":
				return unassignPost(postId());
			case "RESOLVE":
				return resolvePost(postId());
			case "RESOLVE_AND_REVOKE_HELPDESK":
				return resolvePostAndRevokeHelpdesk(postId());
			case "REVOKE_HELPDESK":
				return revokeHelpdesk(postId());
			case "REOPEN":
				return reopenPost(postId());
			case "ESCALATE":
			case "DEESCALATE":
				return setPostEscalated({
					postId: postId(),
					isEscalated: action === "ESCALATE",
				});
		}
	};

	return {
		run,
		isPending: (action: (typeof PRIMARY_HANDLER_ACTIONS)[number]) =>
			action === "RESOLVE" ? resolvePost.pending() : reopenPost.pending(),
	};
}

/** The handler's actions besides the post's main one, behind a three-dot button. */
function HandlerActionsMenu(props: {
	postId: number;
	actions: HelpdeskHandlerAction[];
	/** Resolving next to a one-click action is what turns the request down, so it is labeled declining. */
	hasOneClickAction: boolean;
	requesterUsername: string;
	onAction: (action: PressableAction) => void;
}) {
	const { t } = useTranslation(["helpdesk"]);
	const [confirmingAction, setConfirmingAction] =
		createSignal<PressableAction | null>(null);
	const [isAddingParticipant, setIsAddingParticipant] = createSignal(false);

	const isDecline = (action: HelpdeskHandlerAction) =>
		action === "RESOLVE" && props.hasOneClickAction;
	const labelOf = (action: HelpdeskHandlerAction) =>
		isDecline(action)
			? t("helpdesk:handler.declineAndResolve")
			: t(`helpdesk:handler.actions.${action}`);

	const onAction = (action: HelpdeskHandlerAction) => {
		if (action === "ADD_PARTICIPANT") {
			setIsAddingParticipant(true);
		} else if (REVOKE_ACTIONS.includes(action)) {
			setConfirmingAction(action);
		} else {
			props.onAction(action);
		}
	};

	return (
		<>
			<SendouMenu
				opensLeft
				trigger={
					<SendouButton
						size="small"
						variant="outlined"
						icon={<MoreHorizontal />}
						aria-label={t("helpdesk:handler.moreActions")}
						testId="helpdesk-more-actions-button"
					/>
				}
			>
				<For each={props.actions}>
					{(action) => (
						<SendouMenuItem
							icon={
								<HandlerActionIcon
									action={action}
									isDecline={isDecline(action)}
								/>
							}
							isDestructive={
								isDecline(action) || REVOKE_ACTIONS.includes(action)
							}
							onAction={() => onAction(action)}
							data-testid={handlerActionTestId(action)}
						>
							{labelOf(action)}
						</SendouMenuItem>
					)}
				</For>
			</SendouMenu>
			<Show when={confirmingAction()}>
				{(action) => (
					<FormWithConfirm
						isOpen
						onOpenChange={(isOpen) => {
							if (!isOpen) setConfirmingAction(null);
						}}
						dialogHeading={t("helpdesk:handler.revokeHelpdesk.confirm", {
							user: props.requesterUsername,
						})}
						description={t(
							action() === "REVOKE_HELPDESK"
								? "helpdesk:handler.revokeHelpdesk.descriptionWithoutResolving"
								: "helpdesk:handler.revokeHelpdesk.description",
							{ user: props.requesterUsername },
						)}
						submitButtonText={labelOf(action())}
						submitButtonVariant="destructive"
						onConfirm={() => props.onAction(action())}
					/>
				)}
			</Show>
			{isAddingParticipant() ? (
				<AddParticipantDialog
					postId={props.postId}
					onClose={() => setIsAddingParticipant(false)}
				/>
			) : null}
		</>
	);
}

function HandlerActionIcon(props: {
	action: HelpdeskHandlerAction;
	isDecline?: boolean;
}) {
	const Icon = dynamic(() =>
		props.isDecline ? X : HANDLER_ACTION_ICONS[props.action],
	);

	return <Icon />;
}

function AddParticipantDialog(props: { postId: number; onClose: () => void }) {
	const { t } = useTranslation(["helpdesk", "common"]);

	return (
		<SendouDialog
			heading={t("helpdesk:handler.addParticipant.heading")}
			onClose={props.onClose}
		>
			<SendouForm
				schema={addParticipantSchema}
				mutation={mutations.addParticipant}
				defaultValues={{ postId: props.postId }}
				submitButtonText={t("common:actions.add")}
				submitButtonTestId="helpdesk-add-participant-submit"
				onSuccess={props.onClose}
			>
				{({ FormField }) => <FormField name="userId" />}
			</SendouForm>
		</SendouDialog>
	);
}

/** The users a handler added to the thread, with a button for a handler to take each out again. */
function AddedUsersFact(props: { detail: HelpdeskPostDetailData }) {
	const { t } = useTranslation(["helpdesk"]);
	const post = () => props.detail.post;
	const canAnswer = useHasPermission(post, "ANSWER");
	const removeParticipant = useKeyedMutation(mutations.removeParticipant);

	return (
		<Fact label={t("helpdesk:post.addedUsers")}>
			<ul class={styles.addedUsers} data-testid="helpdesk-added-users">
				<For each={post().addedUsers} keyed={(addedUser) => addedUser.id}>
					{(addedUser) => (
						<li class={styles.addedUser}>
							<UserLink user={addedUser()} />
							{canAnswer() ? (
								<SendouButton
									size="miniscule"
									variant="minimal-destructive"
									icon={<X />}
									aria-label={t("helpdesk:handler.removeParticipant", {
										user: addedUser().username,
									})}
									isPending={removeParticipant.isPendingFor(addedUser().id)}
									onClick={() =>
										removeParticipant(addedUser().id, {
											postId: post().id,
											userId: addedUser().id,
										})
									}
									testId={`helpdesk-remove-participant-${addedUser().id}`}
								/>
							) : null}
						</li>
					)}
				</For>
			</ul>
		</Fact>
	);
}

function handlerActionTestId(action: HelpdeskHandlerAction) {
	return `helpdesk-${action.toLowerCase().replaceAll("_", "-")}-button`;
}

function OneClickChecks(props: { checks: OneClickCheck[] }) {
	const { t } = useTranslation(["helpdesk"]);

	return (
		<ul class={styles.checks} data-testid="helpdesk-one-click-checks">
			<For each={props.checks} keyed={(check) => check.key}>
				{(check) => {
					const Icon = dynamic(() => CHECK_ICONS[check().status]);

					return (
						<li
							class={[
								styles.check,
								{
									[styles.checkWarning]: check().status === "WARNING",
									[styles.checkBlocker]: check().status === "BLOCKER",
								},
							]}
						>
							<Icon size={16} aria-hidden="true" />
							{t(
								`helpdesk:oneClick.check.${check().key}`,
								check().values ?? {},
							)}
						</li>
					);
				}}
			</For>
		</ul>
	);
}

function PostFact(props: {
	fact: HelpdeskPostFact;
	detail: HelpdeskPostDetailData;
}) {
	const { t } = useTranslation(["forms"]);

	const label = () => t(props.fact.label as never);

	return (
		<Switch>
			<Match when={props.fact.type === "USER" ? props.fact : null}>
				{(fact) => (
					<Fact label={label()}>
						<FactUser userId={fact().userId} users={props.detail.users} />
					</Fact>
				)}
			</Match>
			<Match when={props.fact.type === "OPTION" ? props.fact : null}>
				{(fact) => <Fact label={label()}>{t(fact().labelKey as never)}</Fact>}
			</Match>
			<Match when={props.fact.type === "URL" ? props.fact : null}>
				{(fact) => (
					<Fact label={label()}>
						<a href={fact().value} target="_blank" rel="noreferrer nofollow">
							{fact().value}
						</a>
					</Fact>
				)}
			</Match>
			<Match when={props.fact.type === "TEXT" ? props.fact : null}>
				{(fact) => <Fact label={label()}>{fact().value}</Fact>}
			</Match>
		</Switch>
	);
}

function FactUser(props: {
	userId: number;
	users: HelpdeskPostDetailData["users"];
}) {
	const user = () =>
		props.users.find((candidate) => candidate.id === props.userId);

	return (
		<Show when={user()} fallback={`#${props.userId}`}>
			{(shownUser) => <UserLink user={shownUser()} />}
		</Show>
	);
}

function BanFacts(props: {
	ban: NonNullable<HelpdeskPostDetailData["banAppeal"]>;
}) {
	const { t } = useTranslation(["helpdesk"]);

	return (
		<>
			<Fact label={t("helpdesk:post.ban.reason")}>
				{props.ban.reason ?? <i>{t("helpdesk:post.ban.noReason")}</i>}
			</Fact>
			<Fact label={t("helpdesk:post.ban.by")}>
				{props.ban.bannedBy ? (
					<UserLink user={props.ban.bannedBy} />
				) : (
					t("helpdesk:post.ban.automatic")
				)}
			</Fact>
			{props.ban.bannedAt !== null ? (
				<Fact label={t("helpdesk:post.ban.at")}>
					<LocaleTime date={props.ban.bannedAt} options={DATE_OPTIONS} inline />
				</Fact>
			) : null}
			<Fact label={t("helpdesk:post.ban.ends")}>
				{!props.ban.isActive ? (
					t("helpdesk:post.ban.lifted")
				) : props.ban.endsAt ? (
					<LocaleTime date={props.ban.endsAt} options={DATE_OPTIONS} inline />
				) : (
					t("helpdesk:post.ban.permanent")
				)}
			</Fact>
		</>
	);
}

function MatchLink(props: { tournamentId: number; match: TeamMatch }) {
	const { t } = useTranslation(["helpdesk"]);

	return (
		<a
			href={tournamentMatchPage({
				tournamentId: props.tournamentId,
				matchId: props.match.matchId,
			})}
		>
			{props.match.roundName
				? t("helpdesk:post.matchVs", {
						round: props.match.roundName,
						opponent: props.match.opponentName,
					})
				: t("helpdesk:post.matchVsNoRound", {
						opponent: props.match.opponentName,
					})}
		</a>
	);
}

function Fact(props: { label: string; children: JSX.Element }) {
	return (
		<div class={styles.fact}>
			<dt>{props.label}</dt>
			<dd>{props.children}</dd>
		</div>
	);
}
