// twin-of: RematchVotePanel.tsx@7402cac2683a
import { For, Show } from "solid-js";
import { Avatar } from "~/components/Avatar";
import { SendouButton } from "~/components/elements/Button";
import { FormWithConfirm } from "~/components/FormWithConfirm";
import { Check, Clock, RotateCcw, X } from "~/components/icons/lucide";
import type { Fetcher } from "~/glue/fetcher";
import { useActionSubmit } from "~/hooks/useActionSubmit";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { SENDOUQ_LOOKING_PAGE } from "~/utils/urls";
import * as RejoinVote from "../core/RejoinVote";
import { matchSchema } from "../q-match-schemas";
import styles from "./RematchVotePanel.module.css";

type RematchVoteMember = {
	id: number;
	username: string;
	avatar: string | null;
	customUrl: string | null;
};

type RematchVotePanelProps = {
	members: RematchVoteMember[];
	votes: RejoinVote.RejoinVote[];
	viewerUserId: number;
	fetcher: Fetcher<any>;
};

export function RematchVotePanel(props: RematchVotePanelProps) {
	const { t } = useTranslation(["q"]);
	const { submit } = useActionSubmit(matchSchema, { fetcher: props.fetcher });

	const isPending = () => props.fetcher.state() !== "idle";

	const currentRoundSize = () =>
		RejoinVote.currentUserIds(
			props.votes,
			props.members.map((m) => m.id),
		).length;

	const voteResult = () => RejoinVote.result(props.votes);
	const voteResolved = () => voteResult().type === "RESOLVED";
	const voteFailed = () => voteResult().type === "FAILED";
	const viewerVotedYes = () =>
		RejoinVote.userContinueStatus(props.votes, props.viewerUserId) === true;
	const viewerVotedNo = () =>
		RejoinVote.userContinueStatus(props.votes, props.viewerUserId) === false;

	return (
		<div class={styles.root}>
			<div class={styles.prompt}>
				{voteFailed()
					? t("q:match.rematch.fizzled")
					: voteResolved()
						? t("q:match.rematch.resolved", { count: currentRoundSize() })
						: t("q:match.rematch.prompt", { count: currentRoundSize() })}
			</div>
			<ul class={styles.list}>
				<For each={props.members} keyed={(member) => member.id}>
					{(member) => (
						<li class={styles.row}>
							<Avatar user={member()} size="xxs" />
							<span class={`${styles.username} truncate`}>
								{member().username}
							</span>
							<StatusIcon
								status={RejoinVote.userContinueStatus(props.votes, member().id)}
							/>
						</li>
					)}
				</For>
			</ul>
			<Show
				when={!(voteResolved() && viewerVotedYes())}
				fallback={
					<div class={styles.buttons}>
						<a href={SENDOUQ_LOOKING_PAGE}>
							<SendouButton variant="primary" size="small" icon={<RotateCcw />}>
								{t("q:match.rematch.backToQueue")}
							</SendouButton>
						</a>
					</div>
				}
			>
				{voteFailed() || viewerVotedNo() ? null : (
					<div class={styles.buttons}>
						<FormWithConfirm
							fields={[
								["_action", "CAST_CONTINUE_VOTE"],
								["isContinuing", "0"],
							]}
							dialogHeading={t("q:match.rematch.vote.noConfirm")}
							submitButtonText={t("q:match.rematch.vote.no")}
							fetcher={props.fetcher}
						>
							<SendouButton
								variant="outlined"
								size="small"
								isDisabled={isPending()}
							>
								{t("q:match.rematch.vote.no")}
							</SendouButton>
						</FormWithConfirm>
						<SendouButton
							variant="primary"
							size="small"
							isDisabled={isPending() || viewerVotedYes()}
							onClick={() =>
								submit("CAST_CONTINUE_VOTE", { isContinuing: true })
							}
						>
							{t("q:match.rematch.vote.yes")}
						</SendouButton>
					</div>
				)}
			</Show>
		</div>
	);
}

function StatusIcon(props: { status: boolean | null }) {
	return (
		<>
			{props.status === true ? (
				<Check size={18} class={styles.iconYes} aria-label="voted yes" />
			) : props.status === false ? (
				<X size={18} class={styles.iconNo} aria-label="voted no" />
			) : (
				<Clock size={18} aria-label="pending" />
			)}
		</>
	);
}
