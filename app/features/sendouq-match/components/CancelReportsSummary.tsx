import { For, Show } from "solid-js";

interface CancelReport {
	reason: string;
	authorUsername: string;
	nominatedPlayers: Array<{ id: number; username: string }>;
}

/** A canceled match's cancel reports for staff: who requested and accepted, why and whom each team nominated. */
export function CancelReportsSummary(props: {
	/** Requester's report first. */
	cancelReports: CancelReport[];
}) {
	const teamsAgree = () => {
		const nominatedIdSets = props.cancelReports.map(
			(report) => new Set(report.nominatedPlayers.map((player) => player.id)),
		);

		return (
			nominatedIdSets.length === 2 &&
			nominatedIdSets[0].size === nominatedIdSets[1].size &&
			[...nominatedIdSets[0]].every((id) => nominatedIdSets[1].has(id))
		);
	};

	return (
		<Show
			when={props.cancelReports.length > 0}
			fallback={
				<div class="text-lighter text-xs">
					No cancel reports (canceled by staff)
				</div>
			}
		>
			<div class="stack xs">
				<For
					each={props.cancelReports}
					keyed={(report) => report.authorUsername}
				>
					{(report, index) => (
						<div class="text-xs">
							<div class="text-lighter">
								{index() === 0 ? "Requested" : "Accepted"} by{" "}
								{report().authorUsername}
							</div>
							<div>{report().reason}</div>
							<div class="text-lighter">
								Nominated:{" "}
								{report()
									.nominatedPlayers.map((player) => player.username)
									.join(", ")}
							</div>
						</div>
					)}
				</For>
				{props.cancelReports.length === 2 ? (
					<div class="text-xs font-semi-bold">
						{teamsAgree()
							? "Teams nominated the same players"
							: "Teams nominated different players (split)"}
					</div>
				) : null}
			</div>
		</Show>
	);
}
