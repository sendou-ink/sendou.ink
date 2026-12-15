import clsx from "clsx";
import {
	ArrowDownToLine,
	ArrowUpFromLine,
	Ban,
	Check,
	CircleAlert,
	CircleCheck,
	CircleX,
	Heart,
	RotateCcw,
	UserCheck,
	UserMinus,
	X,
	Zap,
} from "lucide-react";
import * as React from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { ActionButton } from "~/components/ActionButton";
import { Avatar } from "~/components/Avatar";
import type { SendouButtonProps } from "~/components/elements/Button";
import { LocaleTime } from "~/components/LocaleTime";
import { UserLink } from "~/components/UserLink";
import { useUser } from "~/features/auth/core/user";
import { useHasPermission, useHasRole } from "~/modules/permissions/hooks";
import { tournamentMatchPage } from "~/utils/urls";
import type { HelpdeskPostFact } from "../core/HelpdeskCategory";
import type { OneClickCheck, TeamMatch } from "../core/TournamentHelpdesk";
import type { HelpdeskPostDetailData } from "../HelpdeskPostDetail.server";
import type {
	HelpdeskHandlerAction,
	HelpdeskOneClickAction,
} from "../helpdesk-constants";
import { helpdeskPostActionSchema } from "../helpdesk-schemas";
import { helpdeskPostPage } from "../helpdesk-urls";
import { HelpdeskCategoryIcon } from "./HelpdeskCategoryIcon";
import { HelpdeskConversation } from "./HelpdeskConversation";
import { HelpdeskNotificationsPrompt } from "./HelpdeskNotificationsPrompt";
import styles from "./HelpdeskPostDetail.module.css";
import { HelpdeskPostImages } from "./HelpdeskPostImages";
import { HelpdeskPostStatusBadge } from "./HelpdeskPostStatusBadge";

const HANDLER_ACTION_BUTTONS: Record<
	HelpdeskHandlerAction,
	{ icon: React.ReactElement; variant: SendouButtonProps["variant"] }
> = {
	ASSIGN_TO_ME: { icon: <UserCheck />, variant: "outlined" },
	UNASSIGN: { icon: <UserMinus />, variant: "minimal" },
	RESOLVE: { icon: <Check />, variant: "outlined-success" },
	RESOLVE_AND_REVOKE_HELPDESK: {
		icon: <Ban />,
		variant: "outlined-destructive",
	},
	REVOKE_HELPDESK: { icon: <Ban />, variant: "outlined-destructive" },
	REOPEN: { icon: <RotateCcw />, variant: "outlined" },
	ESCALATE: { icon: <ArrowUpFromLine />, variant: "minimal" },
	DEESCALATE: { icon: <ArrowDownToLine />, variant: "minimal" },
};

const CHECK_ICONS: Record<OneClickCheck["status"], React.ReactElement> = {
	OK: <CircleCheck size={16} aria-hidden />,
	WARNING: <CircleAlert size={16} aria-hidden />,
	BLOCKER: <CircleX size={16} aria-hidden />,
};

/** A helpdesk post with its conversation: what its requester sees, and for a handler also what they can do to it. */
export function HelpdeskPostDetail({
	detail,
	isOutOfSight,
}: {
	detail: HelpdeskPostDetailData;
	/** Whether the page has it mounted but hidden, see `HelpdeskConversation`. */
	isOutOfSight?: boolean;
}) {
	const { t } = useTranslation(["helpdesk"]);
	const user = useUser();
	const { post } = detail;
	const isRequester = post.author.id === user?.id;
	// the admin holds every permission, but canceling is the requester's alone
	const canCancel = useHasPermission(post, "CANCEL") && isRequester;
	const canHandle = useHasPermission(post, "HANDLE");
	const canAnswer = useHasPermission(post, "ANSWER");
	const isSupporter = useHasRole("SUPPORTER");
	const postPage = helpdeskPostPage(post.id);
	const hasSupporterPriority =
		isSupporter &&
		isRequester &&
		post.tournamentId === null &&
		post.status !== "RESOLVED";

	return (
		<div className={styles.detail}>
			{isRequester && post.status !== "RESOLVED" ? (
				<HelpdeskNotificationsPrompt />
			) : null}
			<article className={styles.post}>
				<header className={styles.header}>
					<HelpdeskCategoryIcon category={post.category} />
					<h2 className={styles.title}>
						{t(`helpdesk:categories.${post.category}.name`)}
					</h2>
					<div className={styles.badges}>
						{post.isEscalated ? (
							<span className={styles.escalated}>
								<ArrowUpFromLine size={14} aria-hidden />
								{t("helpdesk:post.escalated")}
							</span>
						) : null}
						{hasSupporterPriority ? (
							<span
								className={styles.priority}
								title={t("helpdesk:supporterPriority")}
								data-testid="helpdesk-supporter-priority"
							>
								<Heart size={14} fill="currentColor" aria-hidden />
								{t("helpdesk:post.priority")}
							</span>
						) : null}
						<HelpdeskPostStatusBadge
							status={post.status}
							outcome={post.outcome}
							isTournament={post.tournamentId !== null}
						/>
					</div>
				</header>
				{canHandle ? (
					<HandlerBar detail={detail} />
				) : post.status === "ASSIGNED" && post.assignedUser ? (
					<div className={styles.handledBy}>
						{t("helpdesk:post.handledBy", {
							user: post.assignedUser.username,
						})}
					</div>
				) : null}
				<dl className={styles.facts}>
					{!isRequester ? (
						<Fact label={t("helpdesk:post.requestedBy")}>
							<span className={styles.requester}>
								<UserLink user={post.author} />
								{post.authorBanStatus !== "NOT_BANNED" ? (
									<span
										className={styles.authorBanned}
										data-testid="helpdesk-author-banned"
									>
										<Ban size={14} aria-hidden />
										{post.authorBanStatus === "HELPDESK_REVOKED"
											? t("helpdesk:post.authorHelpdeskRevoked")
											: t("helpdesk:post.authorBanned")}
									</span>
								) : null}
							</span>
						</Fact>
					) : null}
					{detail.banAppeal ? <BanFacts ban={detail.banAppeal} /> : null}
					{detail.tournament?.team ? (
						<Fact label={t("helpdesk:post.team")}>
							{t("helpdesk:post.teamRoster", {
								team: detail.tournament.team.name,
								count: detail.tournament.team.memberCount,
								max: detail.tournament.team.maxMembers,
							})}
						</Fact>
					) : null}
					{post.tournamentId !== null && detail.tournament?.currentMatch ? (
						<Fact label={t("helpdesk:post.currentMatch")}>
							<MatchLink
								tournamentId={post.tournamentId}
								match={detail.tournament.currentMatch}
							/>
						</Fact>
					) : null}
					{detail.facts.map((fact) => (
						<PostFact key={fact.label} fact={fact} detail={detail} />
					))}
					{post.message ? (
						<Fact label={t("helpdesk:post.message")}>
							<span className={styles.message}>{post.message}</span>
						</Fact>
					) : null}
					{post.images.length > 0 ? (
						<Fact label={t("helpdesk:post.images")}>
							<HelpdeskPostImages images={post.images} />
						</Fact>
					) : null}
					<Fact label={t("helpdesk:post.opened")}>
						<LocaleTime
							date={post.createdAt}
							options={{
								day: "numeric",
								month: "short",
								year: "numeric",
								hour: "numeric",
								minute: "numeric",
							}}
							inline
						/>
					</Fact>
				</dl>
			</article>
			{detail.threadRoomId !== null ? (
				<HelpdeskConversation
					postId={post.id}
					threadRoomId={detail.threadRoomId}
					notesRoomId={detail.notesRoomId}
					requesterUsername={post.author.username}
					canHandle={canHandle}
					canAnswer={canAnswer}
					isResolved={post.status === "RESOLVED"}
					isOutOfSight={isOutOfSight}
				/>
			) : null}
			{canCancel ? (
				<ActionButton
					schema={helpdeskPostActionSchema}
					action="CANCEL"
					formAction={postPage}
					variant="minimal-destructive"
					size="small"
					formClassName="self-center"
					testId="helpdesk-cancel-button"
					confirm={{
						dialogHeading: t("helpdesk:post.cancel.confirm"),
						description: t("helpdesk:post.cancel.description"),
						submitButtonText: t("helpdesk:post.cancel"),
						submitButtonVariant: "destructive",
					}}
				>
					{t("helpdesk:post.cancel")}
				</ActionButton>
			) : null}
		</div>
	);
}

function HandlerBar({ detail }: { detail: HelpdeskPostDetailData }) {
	const { t } = useTranslation(["helpdesk"]);
	const user = useUser();
	const { post } = detail;
	const canAnswer = useHasPermission(post, "ANSWER");
	const oneClickChecks = detail.oneClickAction
		? (detail.tournament?.oneClickChecks ?? [])
		: [];

	return (
		<div className={styles.handlerBar} data-testid="helpdesk-handler-bar">
			<span className={styles.assignee} data-testid="helpdesk-assignee">
				{post.assignedUser ? (
					<>
						{t("helpdesk:handler.assignedTo")}
						<Avatar user={post.assignedUser} size="xxxs" />
						<strong>
							{post.assignedUser.id === user?.id
								? t("helpdesk:handler.you")
								: post.assignedUser.username}
						</strong>
					</>
				) : (
					t("helpdesk:handler.unassigned")
				)}
			</span>
			<div className={styles.buttons}>
				{detail.handlerActions.map((action) =>
					action === "RESOLVE" && detail.oneClickAction ? (
						<React.Fragment key={action}>
							<OneClickButton
								postId={post.id}
								action={detail.oneClickAction}
								isDisabled={oneClickChecks.some(
									(check) => check.status === "BLOCKER",
								)}
							/>
							<HandlerActionButton
								postId={post.id}
								action={action}
								requesterUsername={post.author.username}
								isDecline
							/>
						</React.Fragment>
					) : (
						<HandlerActionButton
							key={action}
							postId={post.id}
							action={action}
							requesterUsername={post.author.username}
						/>
					),
				)}
			</div>
			{!canAnswer ? (
				<p className={styles.adminOnly} data-testid="helpdesk-admin-only">
					{t("helpdesk:handler.adminOnly")}
				</p>
			) : null}
			{oneClickChecks.length > 0 ? (
				<OneClickChecks checks={oneClickChecks} />
			) : null}
		</div>
	);
}

function OneClickChecks({ checks }: { checks: OneClickCheck[] }) {
	const { t } = useTranslation(["helpdesk"]);

	return (
		<ul className={styles.checks} data-testid="helpdesk-one-click-checks">
			{checks.map((check) => (
				<li
					key={check.key}
					className={clsx(styles.check, {
						[styles.checkWarning]: check.status === "WARNING",
						[styles.checkBlocker]: check.status === "BLOCKER",
					})}
				>
					{CHECK_ICONS[check.status]}
					{t(`helpdesk:oneClick.check.${check.key}`, check.values ?? {})}
				</li>
			))}
		</ul>
	);
}

function HandlerActionButton({
	postId,
	action,
	requesterUsername,
	isDecline = false,
}: {
	postId: number;
	action: HelpdeskHandlerAction;
	requesterUsername: string;
	/** Shown as declining: resolving next to a one-click action is what turns the request down. */
	isDecline?: boolean;
}) {
	const { t } = useTranslation(["helpdesk"]);
	const label = isDecline
		? t("helpdesk:handler.declineAndResolve")
		: t(`helpdesk:handler.actions.${action}`);

	return (
		<ActionButton
			schema={helpdeskPostActionSchema}
			action={action}
			formAction={helpdeskPostPage(postId)}
			size="small"
			icon={isDecline ? <X /> : HANDLER_ACTION_BUTTONS[action].icon}
			variant={
				isDecline
					? "outlined-destructive"
					: HANDLER_ACTION_BUTTONS[action].variant
			}
			testId={`helpdesk-${action.toLowerCase().replaceAll("_", "-")}-button`}
			confirm={
				action === "RESOLVE_AND_REVOKE_HELPDESK" || action === "REVOKE_HELPDESK"
					? {
							dialogHeading: t("helpdesk:handler.revokeHelpdesk.confirm", {
								user: requesterUsername,
							}),
							description: t(
								action === "REVOKE_HELPDESK"
									? "helpdesk:handler.revokeHelpdesk.descriptionWithoutResolving"
									: "helpdesk:handler.revokeHelpdesk.description",
								{ user: requesterUsername },
							),
							submitButtonText: label,
							submitButtonVariant: "destructive",
						}
					: undefined
			}
		>
			{label}
		</ActionButton>
	);
}

function OneClickButton({
	postId,
	action,
	isDisabled,
}: {
	postId: number;
	action: HelpdeskOneClickAction;
	isDisabled: boolean;
}) {
	const { t } = useTranslation(["helpdesk"]);

	return (
		<ActionButton
			schema={helpdeskPostActionSchema}
			action="RUN_ONE_CLICK"
			formAction={helpdeskPostPage(postId)}
			size="small"
			variant="outlined-success"
			icon={<Zap />}
			isDisabled={isDisabled}
			testId="helpdesk-one-click-button"
		>
			{t(`helpdesk:oneClick.action.${action}`)}
		</ActionButton>
	);
}

function PostFact({
	fact,
	detail,
}: {
	fact: HelpdeskPostFact;
	detail: HelpdeskPostDetailData;
}) {
	const { t } = useTranslation(["forms"]);

	const label = t(fact.label as never);

	switch (fact.type) {
		case "USER": {
			const user = detail.users.find(
				(candidate) => candidate.id === fact.userId,
			);
			return (
				<Fact label={label}>
					{user ? <UserLink user={user} /> : `#${fact.userId}`}
				</Fact>
			);
		}
		case "OPTION":
			return <Fact label={label}>{t(fact.labelKey as never)}</Fact>;
		case "URL":
			return (
				<Fact label={label}>
					<a href={fact.value} target="_blank" rel="noreferrer nofollow">
						{fact.value}
					</a>
				</Fact>
			);
		case "TEXT":
			return <Fact label={label}>{fact.value}</Fact>;
	}
}

const BAN_DATE_OPTIONS = {
	day: "numeric",
	month: "short",
	year: "numeric",
	hour: "numeric",
	minute: "numeric",
} as const;

function BanFacts({
	ban,
}: {
	ban: NonNullable<HelpdeskPostDetailData["banAppeal"]>;
}) {
	const { t } = useTranslation(["helpdesk"]);

	return (
		<>
			<Fact label={t("helpdesk:post.ban.reason")}>
				{ban.reason ?? <i>{t("helpdesk:post.ban.noReason")}</i>}
			</Fact>
			<Fact label={t("helpdesk:post.ban.by")}>
				{ban.bannedBy ? (
					<UserLink user={ban.bannedBy} />
				) : (
					t("helpdesk:post.ban.automatic")
				)}
			</Fact>
			{ban.bannedAt !== null ? (
				<Fact label={t("helpdesk:post.ban.at")}>
					<LocaleTime date={ban.bannedAt} options={BAN_DATE_OPTIONS} inline />
				</Fact>
			) : null}
			<Fact label={t("helpdesk:post.ban.ends")}>
				{!ban.isActive ? (
					t("helpdesk:post.ban.lifted")
				) : ban.endsAt ? (
					<LocaleTime date={ban.endsAt} options={BAN_DATE_OPTIONS} inline />
				) : (
					t("helpdesk:post.ban.permanent")
				)}
			</Fact>
		</>
	);
}

function MatchLink({
	tournamentId,
	match,
}: {
	tournamentId: number;
	match: TeamMatch;
}) {
	const { t } = useTranslation(["helpdesk"]);

	return (
		<Link to={tournamentMatchPage({ tournamentId, matchId: match.matchId })}>
			{match.roundName
				? t("helpdesk:post.matchVs", {
						round: match.roundName,
						opponent: match.opponentName,
					})
				: t("helpdesk:post.matchVsNoRound", { opponent: match.opponentName })}
		</Link>
	);
}

function Fact({
	label,
	children,
}: {
	label: string;
	children: React.ReactNode;
}) {
	return (
		<div className={styles.fact}>
			<dt>{label}</dt>
			<dd>{children}</dd>
		</div>
	);
}
