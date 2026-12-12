// twin-of: plus.voting.results.tsx@08e0f90c9209

import { For } from "solid-js";
import { LocaleTime } from "~/components/LocaleTime";
import { useLoaderData } from "~/glue/matches";
import type { MetaFunction } from "~/utils/http";
import { metaTags, ogPageImage, type SerializeFrom } from "~/utils/remix";
import { PLUS_SERVER_DISCORD_URL, userPage } from "~/utils/urls";
import type { loader } from "../loaders/plus.voting.results.server";
import styles from "../plus-voting-results.module.css";

export const meta: MetaFunction = (args) => {
	return metaTags({
		title: "Plus Server voting results",
		ogTitle: "Plus Server voting results",
		description:
			"Plus Server (+1, +2 and +3) voting results for the latest season.",
		image: ogPageImage("plus"),
		location: args.location,
	});
};

export default function PlusVotingResultsPage() {
	const data = useLoaderData<typeof loader>();

	return (
		<div class="stack md">
			<h2 class="text-center">
				Voting results for{" "}
				<LocaleTime
					date={
						new Date(
							data.lastCompletedVoting.year,
							data.lastCompletedVoting.month,
						)
					}
					options={{
						month: "numeric",
						year: "numeric",
					}}
					inline
					wallClock
				/>
			</h2>
			{data.ownScores && data.ownScores.length > 0 ? (
				<>
					<ul class={[styles.ownScores, "stack sm"]}>
						<For each={data.ownScores}>
							{(result) => (
								<li>
									You{" "}
									{result.passedVoting ? (
										<span class={styles.success}>passed</span>
									) : (
										<span class={styles.fail}>didn&apos;t pass</span>
									)}{" "}
									the +{result.tier} voting
									{typeof result.score === "number"
										? `, your score was ${result.score}% ${
												result.betterThan
													? `(better than ${result.betterThan}% others)`
													: ""
											}`
										: ""}
								</li>
							)}
						</For>
					</ul>
					<div class="text-sm text-center text-lighter">
						<a href={PLUS_SERVER_DISCORD_URL} target="_blank" rel="noreferrer">
							Join the Discord server
						</a>{" "}
						to get the correct role. In some cases you might need to rejoin the
						server.
					</div>
				</>
			) : null}
			{!data.ownScores ? (
				<div class="text-center text-sm">
					You weren&apos;t in the voting this month.
				</div>
			) : null}
			{data.results ? <Results results={data.results} /> : null}
		</div>
	);
}

function Results(props: {
	results: NonNullable<SerializeFrom<typeof loader>["results"]>;
}) {
	return (
		<div>
			<div class="text-xs text-lighter">S = Suggested user</div>
			<div class="stack lg">
				<For each={props.results}>
					{(tiersResults) => (
						<div class="stack md">
							<h3 class={styles.tierHeader}>
								<span>+{tiersResults.tier}</span>
							</h3>
							{(["passed", "failed"] as const).map((status) => (
								<div class={styles.passedInfoContainer}>
									<h4 class={styles.passedHeader}>
										{status === "passed" ? "Passed" : "Didn't pass"} (
										{tiersResults[status].length})
									</h4>
									<For each={tiersResults[status]}>
										{(user) => (
											<a
												href={userPage(user)}
												class={[
													styles.userStatus,
													{ [styles.userStatusFailed]: status === "failed" },
												]}
											>
												{user.wasSuggested ? (
													<span class={styles.suggestionS}>S</span>
												) : null}
												{user.username}
											</a>
										)}
									</For>
								</div>
							))}
						</div>
					)}
				</For>
			</div>
		</div>
	);
}
