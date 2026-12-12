// twin-of: plus.voting.tsx@56a6afa57684
import { useLocation } from "@solidjs/router";
import { Match, Show, Switch } from "solid-js";
import { Alert } from "~/components/Alert";
import { Avatar } from "~/components/Avatar";
import { SendouButton } from "~/components/elements/Button";
import { Markdown } from "~/components/Markdown";
import { NoteAvatar } from "~/components/NoteAvatar";
import { RelativeTime } from "~/components/RelativeTime";
import { SubmitButton } from "~/components/SubmitButton";
import { usePlusVoting } from "~/features/plus-voting/core";
import { UserCard } from "~/features/user-card/components/UserCard";
import { useFetcher } from "~/glue/fetcher";
import { useLoaderData } from "~/glue/matches";
import type { MetaFunction } from "~/utils/http";
import { metaTags, ogPageImage } from "~/utils/remix";
import { PlusSuggestionComments } from "../../plus-suggestions/routes/plus.suggestions";
import type { PlusVotingLoaderData } from "../loaders/plus.voting.server";
import styles from "./plus.voting.module.css";

export const meta: MetaFunction = (args) => {
	return metaTags({
		title: "Plus Server Voting",
		image: ogPageImage("plus"),
		location: args.location,
	});
};

type TimeInfoData = Extract<PlusVotingLoaderData, { type: "timeInfo" }>;
type VotingData = Extract<PlusVotingLoaderData, { type: "voting" }>;

export default function PlusVotingPage() {
	const data = useLoaderData<PlusVotingLoaderData>();

	return (
		<Switch>
			<Match when={data.type === "noTimeDefinedInfo"}>
				<div class="text-center text-lighter text-sm">
					Next voting date to be announced
				</div>
			</Match>
			<Match when={data.type === "timeInfo" && (data as TimeInfoData)}>
				{(timeInfoData) => <VotingTimingInfo data={timeInfoData()} />}
			</Match>
			<Match when={data.type === "voting" && (data as VotingData)}>
				{(votingData) => <Voting data={votingData()} />}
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

function Voting(props: { data: VotingData }) {
	const randomTip = tips[Math.floor(Math.random() * 3)];
	const { currentUser, previous, votes, addVote, undoLast, isReady, progress } =
		usePlusVoting(() => props.data.usersForVoting);
	const fetcher = useFetcher();
	const location = useLocation();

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
						<form
							method="post"
							action={`${location.pathname}${location.search}`}
							onSubmit={(event) => {
								event.preventDefault();
								void fetcher.submit(event.currentTarget, { method: "post" });
							}}
						>
							<input
								type="hidden"
								name="votes"
								value={JSON.stringify(votes())}
							/>
							<SubmitButton
								class={styles.votingSubmitButton}
								state={fetcher.state()}
							>
								Submit votes
							</SubmitButton>
						</form>
					}
				>
					{(votedUser) => (
						<div class="stack md items-center">
							<h2>
								<UserCard userId={votedUser().user.id}>
									<span class={styles.votingUserTrigger}>
										<NoteAvatar
											sentiment={
												props.data.userCards[votedUser().user.id]?.privateNote
													?.sentiment
											}
											size="lg"
										>
											<Avatar user={votedUser().user} size="lg" />
										</NoteAvatar>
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
											<div class={styles.votingBioMarkdown}>
												<Markdown>{bio().text}</Markdown>
											</div>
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
