import { Match, Switch } from "solid-js";
import { SendouButton } from "~/components/elements/Button";
import { RotateCcw } from "~/components/icons/lucide";
import * as sendouqMutations from "~/features/sendouq/api/q-mutations";
import { useMutation } from "~/hooks/useMutation";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { SENDOUQ_LOOKING_PAGE } from "~/utils/urls";
import * as mutations from "../api/q-match-mutations";
import type { SendouQMatchData } from "../api/q-match-queries";
import * as RejoinVote from "../core/RejoinVote";
import { useSendouQMatch } from "../q-match-hooks";
import { RematchVotePanel } from "./RematchVotePanel";

export function MatchmadeRejoinSection(props: {
	viewerGroup: ViewerGroup;
	viewerUserId: number;
	awaitingConfirmation: boolean;
	isOnReporterTeam: boolean;
}) {
	const data = useSendouQMatch();
	const castVote = useMutation(mutations.castContinueVote);

	const votes = () =>
		RejoinVote.extractOwnGroupVotesFromSendouqMatch(
			data.match,
			props.viewerUserId,
		);

	return (
		<Switch>
			<Match when={!votes()}>{null}</Match>
			<Match
				when={
					RejoinVote.userContinueStatus(votes()!, props.viewerUserId) === false
				}
			>
				<DeclinedSection />
			</Match>
			{/* During awaiting confirmation, only reporter team can cascade. */}
			<Match when={!(props.awaitingConfirmation && !props.isOnReporterTeam)}>
				<RematchVotePanel
					members={props.viewerGroup.members.map((m) => ({
						id: m.id,
						username: m.username,
						avatar: m.avatar,
						customUrl: m.customUrl,
					}))}
					votes={votes()!}
					viewerUserId={props.viewerUserId}
					onVote={(isContinuing) =>
						void castVote({ matchId: data.match.id, isContinuing })
					}
					isVoting={castVote.pending()}
				/>
			</Match>
		</Switch>
	);
}

export function TrustedRejoinSection(props: {
	viewerGroup: ViewerGroup;
	hasJoinedNewGroup: boolean;
	someGroupMemberHasJoinedNewGroup: boolean;
}) {
	const { t } = useTranslation(["q"]);
	const data = useSendouQMatch();
	const lookAgain = useMutation(mutations.lookAgain);

	return (
		<Switch
			fallback={
				<div class="stack md items-center">
					<SendouButton
						variant="primary"
						isPending={lookAgain.pending()}
						onClick={() => {
							void lookAgain({
								matchId: data.match.id,
								previousGroupId: props.viewerGroup.id,
							});
						}}
					>
						{t("q:match.actions.lookAgain")}
					</SendouButton>
				</div>
			}
		>
			<Match when={props.hasJoinedNewGroup}>
				<div class="stack md items-center">
					<a href={SENDOUQ_LOOKING_PAGE}>
						<SendouButton variant="primary" icon={<RotateCcw />}>
							{t("q:match.rematch.backToQueue")}
						</SendouButton>
					</a>
				</div>
			</Match>
			{/* the whole group has to be free for it, so offering it here could only fail */}
			<Match when={props.someGroupMemberHasJoinedNewGroup}>
				<RejoinQueueSection
					explanation={t("q:match.rematch.memberJoinedNewGroup")}
				/>
			</Match>
		</Switch>
	);
}

type ViewerGroup = SendouQMatchData["match"]["groupAlpha"];

function DeclinedSection() {
	const { t } = useTranslation(["q"]);

	return <RejoinQueueSection explanation={t("q:match.rematch.declined")} />;
}

function RejoinQueueSection(props: { explanation: string }) {
	const { t } = useTranslation(["q"]);
	const rejoinQueue = useMutation(sendouqMutations.joinQueue);
	return (
		<div class="stack md items-center">
			<p class="text-lighter text-sm text-center">{props.explanation}</p>
			<SendouButton
				variant="minimal"
				class="text-sm font-bold"
				isPending={rejoinQueue.pending()}
				onClick={() => void rejoinQueue({ direct: true })}
			>
				{t("q:match.rematch.rejoinQueue")}
			</SendouButton>
		</div>
	);
}

export function OffSeasonRejoinSection() {
	const { t } = useTranslation(["q"]);
	return (
		<p class="text-lighter text-sm text-center">
			{t("q:match.rematch.offSeason")}
		</p>
	);
}
