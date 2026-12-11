// twin-of: ParticipationPill.tsx@6da932414b6d
import { For, Show } from "solid-js";
import styles from "./ParticipationPill.module.css";
import type { UserResultsTableProps } from "./UserResultsTable";

export function ParticipationPill(props: {
	setResults: UserResultsTableProps["results"][number]["setResults"];
}) {
	const playedPercentage = (setResults: NonNullable<typeof props.setResults>) =>
		Math.round((setResults.filter(Boolean).length / setResults.length) * 100);

	return (
		<Show when={props.setResults}>
			{(setResults) => (
				<div class={styles.container}>
					<div class={styles.text}>{playedPercentage(setResults())}%</div>
					<div class={styles.pill}>
						<For each={setResults()} keyed={false}>
							{(result) => (
								<div
									class={[
										styles.pillLine,
										{ [styles.participating]: Boolean(result()) },
									]}
								/>
							)}
						</For>
					</div>
				</div>
			)}
		</Show>
	);
}
