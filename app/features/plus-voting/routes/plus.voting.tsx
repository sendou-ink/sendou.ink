import { defineFileRoute } from "@solidjs/router/fs";
import { createMemo, Match, Show, Switch } from "solid-js";
import { Alert } from "~/components/Alert";
import { Avatar } from "~/components/Avatar";
import { SendouButton } from "~/components/elements/Button";
import { Markdown } from "~/components/Markdown";
import { RelativeTime } from "~/components/RelativeTime";
import {
	type PlusVoteFromFE,
	usePlusVoting,
} from "~/features/plus-voting/core";
import {
	UserCard,
	useUserCardData,
} from "~/features/user-card/components/UserCard";
import { useUserCards } from "~/features/user-card/user-card-hooks";
import { useMetaTags } from "~/hooks/useMetaTags";
import { useMutation } from "~/hooks/useMutation";
import { ogPageImage } from "~/utils/meta-tags";
import { PlusSuggestionComments } from "../../plus-suggestions/routes/plus.suggestions";
import * as mutations from "../api/plus-voting-mutations";
import * as queries from "../api/plus-voting-queries";
import styles from "./plus.voting.module.css";

export const route = defineFileRoute("/plus/voting", {
	preload: () => void queries.plusVotingStatus(),
});

type TimeInfoData = Extract<queries.PlusVotingData, { type: "timeInfo" }>;
type VotingData = Extract<queries.PlusVotingData, { type: "voting" }>;

export default function PlusVotingPage() {
	const data = createMemo(() => queries.plusVotingStatus());
	const submitVotes = useMutation(mutations.submitVotes);

	useMetaTags(() => ({
		title: "Plus Server Voting",
		image: ogPageImage("plus"),
	}));

	const timeInfoData = () => {
		const current = data();
		return current.type === "timeInfo" ? current : null;
	};
	const votingData = () => {
		const current = data();
		return current.type === "voting" ? current : null;
	};

	return (
		<Switch>
			<Match when={data().type === "noTimeDefinedInfo"}>
				<div class="text-center text-lighter text-sm">
					Next voting date to be announced
				</div>
			</Match>
			<Match when={timeInfoData()}>
				{(timeInfo) => <VotingTimingInfo data={timeInfo()} />}
			</Match>
			<Match when={votingData()}>
				{(voting) => (
					<Voting
						data={voting()}
						onSubmit={(votes) => void submitVotes(votes)}
						isSubmitting={submitVotes.pending()}
					/>
				)}
			</Match>
		</Switch>
	);
}

function VotingTimingInfo(props: { data: TimeInfoData }) {
	return (
		<div class="stack md">
			{props.data.voted ? (
				<Alert variation="SUCCESS">You have voted</Alert>
			) : null}
			<div class="text-sm text-center">
				{props.data.timeInfo.timing === "starts"
					? "Next voting starts"
					: "Voting is currently happening. Ends"}{" "}
				<RelativeTime timestamp={props.data.timeInfo.timestamp}>
					{props.data.timeInfo.relativeTime}
				</RelativeTime>
			</div>
		</div>
	);
}

const tips = [
	"Voting progress is saved locally",
	"You can use S (-1) and K (+1) keys on desktop to vote",
	"You +1 yourself automatically",
];

function Voting(props: {
	data: VotingData;
	onSubmit: (votes: PlusVoteFromFE[]) => void;
	isSubmitting: boolean;
}) {
	const randomTip = tips[Math.floor(Math.random() * 3)];
	const { currentUser, previous, votes, addVote, undoLast, isReady, progress } =
		usePlusVoting(() => props.data.usersForVoting);
	const votedUserCard = useUserCardData(() => currentUser()?.user.id);

	useUserCards(() =>
		props.data.usersForVoting.flatMap(({ user, suggestion }) => [
			user.id,
			...(suggestion?.entries ?? []).map((entry) => entry.author.id),
		]),
	);

	return (
		<Show when={isReady()}>
			<div class={[styles.votingContainer, "stack md"]}>
				<div class="stack xs">
					<div class="text-sm text-center">
						Voting ends{" "}
						<RelativeTime timestamp={props.data.votingEnds.timestamp}>
							{props.data.votingEnds.relativeTime}
						</RelativeTime>
					</div>
					<Show when={progress()}>
						{(currentProgress) => (
							<progress
								class={styles.votingProgress}
								value={currentProgress()[0]}
								max={currentProgress()[1]}
								title={`Voting progress ${currentProgress()[0]} out of ${currentProgress()[1]}`}
							/>
						)}
					</Show>
				</div>
				<Show
					when={previous()}
					fallback={
						<p class={[styles.votingHintRow, "text-sm text-lighter"]}>
							Tip: {randomTip}
						</p>
					}
				>
					{(previousVote) => (
						<p class={[styles.votingHintRow, "text-sm text-lighter"]}>
							<span>
								Previously{" "}
								<span
									class={
										previousVote().score > 0 ? "text-success" : "text-error"
									}
								>
									{previousVote().score > 0 ? "+" : ""}
									{previousVote().score}
								</span>{" "}
								on {previousVote().user.username}.
							</span>
							<SendouButton
								class="ml-auto"
								variant="minimal"
								onClick={undoLast}
							>
								Undo?
							</SendouButton>
						</p>
					)}
				</Show>
				<Show
					when={currentUser()}
					fallback={
						<SendouButton
							class={styles.votingSubmitButton}
							onClick={() => props.onSubmit(votes())}
							isPending={props.isSubmitting}
						>
							Submit votes
						</SendouButton>
					}
				>
					{(votedUser) => (
						<div class="stack md items-center">
							<h2>
								<UserCard userId={votedUser().user.id}>
									<span class={styles.votingUserTrigger}>
										<Avatar
											user={votedUser().user}
											size="lg"
											sentiment={votedUserCard()?.privateNote?.sentiment}
										/>
										{votedUser().user.username}
									</span>
								</UserCard>
							</h2>
							<div class="stack horizontal lg">
								<SendouButton
									class={`${styles.votingVoteButton} ${styles.votingVoteButtonDownvote}`}
									variant="outlined"
									onClick={() => addVote("downvote")}
								>
									-1
								</SendouButton>
								<SendouButton
									class={styles.votingVoteButton}
									variant="outlined"
									onClick={() => addVote("upvote")}
								>
									+1
								</SendouButton>
							</div>
							<Show when={votedUser().suggestion}>
								{(suggestion) => (
									<PlusSuggestionComments
										suggestion={suggestion()}
										defaultOpen
									/>
								)}
							</Show>
							<Show when={votedUser().user.bio}>
								{(bio) => (
									<article class="w-full">
										<h2 class={styles.votingBioHeader}>Bio</h2>
										{bio().markdown ? (
											<Markdown class={styles.votingBioMarkdown}>
												{bio().text}
											</Markdown>
										) : (
											bio().text
										)}
									</article>
								)}
							</Show>
						</div>
					)}
				</Show>
			</div>
		</Show>
	);
}
