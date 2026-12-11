// twin-of: RejoinSections.tsx@b8fa663a5968
import { Match, Switch } from "solid-js";
import { SendouButton } from "~/components/elements/Button";
import { RotateCcw } from "~/components/icons/lucide";
import { frontPageSchema } from "~/features/sendouq/q-action-schemas";
import { useFetcher } from "~/glue/fetcher";
import { useActionSubmit } from "~/hooks/useActionSubmit";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { SENDOUQ_LOOKING_PAGE, SENDOUQ_PAGE } from "~/utils/urls";
import * as RejoinVote from "../core/RejoinVote";
import type { SendouQMatchLoaderData } from "../loaders/q.match.$id.server";
import { matchSchema } from "../q-match-schemas";
import { RematchVotePanel } from "./RematchVotePanel";

export function MatchmadeRejoinSection(props: {
	data: SendouQMatchLoaderData;
	viewerGroup: NonNullable<SendouQMatchLoaderData["match"]["groupAlpha"]>;
	viewerUserId: number;
	awaitingConfirmation: boolean;
	isOnReporterTeam: boolean;
}) {
	const voteFetcher = useFetcher();

	const votes = () =>
		RejoinVote.extractOwnGroupVotesFromSendouqMatch(
			props.data.match,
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
					fetcher={voteFetcher}
				/>
			</Match>
		</Switch>
	);
}

export function TrustedRejoinSection(props: {
	viewerGroup: NonNullable<SendouQMatchLoaderData["match"]["groupAlpha"]>;
	hasJoinedNewGroup: boolean;
	someGroupMemberHasJoinedNewGroup: boolean;
}) {
	const { t } = useTranslation(["q"]);
	const lookAgain = useActionSubmit(matchSchema);

	return (
		<Switch
			fallback={
				<div class="stack md items-center">
					<SendouButton
						variant="primary"
						isPending={lookAgain.state() !== "idle"}
						onClick={() => {
							lookAgain.submit("LOOK_AGAIN", {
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

function DeclinedSection() {
	const { t } = useTranslation(["q"]);

	return <RejoinQueueSection explanation={t("q:match.rematch.declined")} />;
}

function RejoinQueueSection(props: { explanation: string }) {
	const { t } = useTranslation(["q"]);
	const rejoinQueue = useActionSubmit(frontPageSchema, {
		action: SENDOUQ_PAGE,
	});
	return (
		<div class="stack md items-center">
			<p class="text-lighter text-sm text-center">{props.explanation}</p>
			<SendouButton
				variant="minimal"
				class="text-sm font-bold"
				isPending={rejoinQueue.state() !== "idle"}
				onClick={() => {
					rejoinQueue.submit("JOIN_QUEUE", { direct: "true" });
				}}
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
