import {
	ArrowDownToLine,
	ArrowUpFromLine,
	Check,
	RotateCcw,
	UserCheck,
	UserMinus,
	X,
} from "lucide-react";
import type * as React from "react";
import { useTranslation } from "react-i18next";
import { ActionButton } from "~/components/ActionButton";
import { Avatar } from "~/components/Avatar";
import type { SendouButtonProps } from "~/components/elements/Button";
import { LocaleTime } from "~/components/LocaleTime";
import { UserLink } from "~/components/UserLink";
import { useUser } from "~/features/auth/core/user";
import { useHasPermission } from "~/modules/permissions/hooks";
import type { HelpdeskPostFact } from "../core/HelpdeskCategory";
import type { HelpdeskPostDetailData } from "../HelpdeskPostDetail.server";
import type { HelpdeskHandlerAction } from "../helpdesk-constants";
import { helpdeskPostActionSchema } from "../helpdesk-schemas";
import { helpdeskPostPage } from "../helpdesk-urls";
import { HelpdeskCategoryIcon } from "./HelpdeskCategoryIcon";
import { HelpdeskConversation } from "./HelpdeskConversation";
import styles from "./HelpdeskPostDetail.module.css";
import { HelpdeskPostStatusBadge } from "./HelpdeskPostStatusBadge";

const HANDLER_ACTION_BUTTONS: Record<
	HelpdeskHandlerAction,
	{ icon: React.ReactElement; variant: SendouButtonProps["variant"] }
> = {
	ASSIGN_TO_ME: { icon: <UserCheck />, variant: "primary" },
	UNASSIGN: { icon: <UserMinus />, variant: "minimal" },
	RESOLVE: { icon: <Check />, variant: "outlined-success" },
	DECLINE: { icon: <X />, variant: "outlined-destructive" },
	REOPEN: { icon: <RotateCcw />, variant: "outlined" },
	ESCALATE: { icon: <ArrowUpFromLine />, variant: "minimal" },
	DEESCALATE: { icon: <ArrowDownToLine />, variant: "minimal" },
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
	const canCancel = useHasPermission(detail.post, "CANCEL");
	const canHandle = useHasPermission(detail.post, "HANDLE");
	const { post } = detail;
	const postPage = helpdeskPostPage(post.id);

	return (
		<div className={styles.detail}>
			<article className={styles.post}>
				<header className={styles.header}>
					<HelpdeskCategoryIcon category={post.category} />
					<h2 className={styles.title}>
						{t(`helpdesk:categories.${post.category}.name`)}
					</h2>
					{post.isEscalated ? (
						<span className={styles.escalated}>
							<ArrowUpFromLine size={14} aria-hidden />
							{t("helpdesk:post.escalated")}
						</span>
					) : null}
					<HelpdeskPostStatusBadge
						status={post.status}
						outcome={post.outcome}
					/>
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
					{post.author.id !== user?.id ? (
						<Fact label={t("helpdesk:post.requestedBy")}>
							<UserLink user={post.author} />
						</Fact>
					) : null}
					{detail.facts.map((fact) => (
						<PostFact key={fact.label} fact={fact} users={detail.users} />
					))}
					{post.message ? (
						<Fact label={t("helpdesk:post.message")}>
							<span className={styles.message}>{post.message}</span>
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
					canHandle={canHandle}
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

	const isAssignmentAction = (action: HelpdeskHandlerAction) =>
		action === "ASSIGN_TO_ME" || action === "UNASSIGN";
	const assignmentActions = detail.handlerActions.filter(isAssignmentAction);
	const otherActions = detail.handlerActions.filter(
		(action) => !isAssignmentAction(action),
	);

	return (
		<div className={styles.handlerBar} data-testid="helpdesk-handler-bar">
			<div className={styles.assignment}>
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
				<HandlerActionButtons postId={post.id} actions={assignmentActions} />
			</div>
			{otherActions.length > 0 ? (
				<HandlerActionButtons postId={post.id} actions={otherActions} />
			) : null}
		</div>
	);
}

function HandlerActionButtons({
	postId,
	actions,
}: {
	postId: number;
	actions: HelpdeskHandlerAction[];
}) {
	const { t } = useTranslation(["helpdesk"]);

	if (actions.length === 0) return null;

	return (
		<div className={styles.buttons}>
			{actions.map((action) => (
				<ActionButton
					key={action}
					schema={helpdeskPostActionSchema}
					action={action}
					formAction={helpdeskPostPage(postId)}
					size="small"
					icon={HANDLER_ACTION_BUTTONS[action].icon}
					variant={HANDLER_ACTION_BUTTONS[action].variant}
					testId={`helpdesk-${action.toLowerCase().replaceAll("_", "-")}-button`}
				>
					{t(`helpdesk:handler.actions.${action}`)}
				</ActionButton>
			))}
		</div>
	);
}

function PostFact({
	fact,
	users,
}: {
	fact: HelpdeskPostFact;
	users: HelpdeskPostDetailData["users"];
}) {
	const { t } = useTranslation(["forms"]);

	const label = t(fact.label as never);

	switch (fact.type) {
		case "USER": {
			const user = users.find((candidate) => candidate.id === fact.userId);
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
