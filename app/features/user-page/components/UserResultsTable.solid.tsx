// twin-of: UserResultsTable.tsx@c90ebb1c7f63
import { For } from "solid-js";
import { SendouButton } from "~/components/elements/Button";
import { SendouPopover } from "~/components/elements/Popover";
import { Users } from "~/components/icons/lucide";
import { LocaleTime } from "~/components/LocaleTime";
import { Placement } from "~/components/Placement";
import { Table } from "~/components/Table";
import { TierPill } from "~/components/TierPill";
import { UserLink } from "~/components/UserLink";
import { tournamentBracketsPage } from "~/features/tournament-bracket/tournament-bracket-urls";
import { useTranslation } from "~/modules/i18n/useTranslation";
import {
	calendarEventPage,
	smallImageUrl,
	tournamentTeamPage,
} from "~/utils/urls";
import type { UserResultsLoaderData } from "../loaders/u.$identifier.results.server";
import {
	HIGHLIGHT_CHECKBOX_NAME,
	HIGHLIGHT_TOURNAMENT_CHECKBOX_NAME,
} from "../user-page-constants";
import { ParticipationPill } from "./ParticipationPill";
import styles from "./UserResultsTable.module.css";

export type UserResultsTableProps = {
	results: UserResultsLoaderData["results"]["value"];
	id: string;
	hasHighlightCheckboxes?: boolean;
};

type UserResult = UserResultsTableProps["results"][number];

// team ids of the two result types are from different tables and can collide
const resultRowId = (result: UserResult) =>
	result.tournamentId
		? `tournament-${result.teamId}`
		: `event-${result.teamId}`;

export function UserResultsTable(props: UserResultsTableProps) {
	const { t } = useTranslation("user");

	const placementHeaderId = () => `${props.id}-th-placement`;

	return (
		<Table>
			<thead>
				<tr>
					{props.hasHighlightCheckboxes ? <th /> : null}
					<th id={placementHeaderId()}>{t("results.placing")}</th>
					<th>{t("results.tournament")}</th>
					<th>{t("results.date")}</th>
					<th>{t("results.participation")}</th>
					<th>{t("results.team")}</th>
				</tr>
			</thead>
			<tbody>
				<For each={props.results} keyed={resultRowId}>
					{(result, i) => {
						// short checkbox label e.g. "Big House 10 Placing 20th" rather than the whole row
						const placementCellId = () =>
							`${props.id}-${resultRowId(result())}-placement`;
						const nameCellId = () =>
							`${props.id}-${resultRowId(result())}-name`;

						return (
							<tr>
								{props.hasHighlightCheckboxes ? (
									<td>
										<input
											value={result().teamId}
											aria-labelledby={`${nameCellId()} ${placementHeaderId()} ${placementCellId()}`}
											name={
												result().tournamentId
													? HIGHLIGHT_TOURNAMENT_CHECKBOX_NAME
													: HIGHLIGHT_CHECKBOX_NAME
											}
											type="checkbox"
											defaultChecked={Boolean(result().isHighlight)}
										/>
									</td>
								) : null}
								<td class="pl-4 whitespace-nowrap" id={placementCellId()}>
									<div class="stack horizontal xs items-end">
										<Placement placement={result().placement} />{" "}
										<div class="text-lighter">
											/ {result().participantCount}
										</div>
									</div>
								</td>
								<td id={nameCellId()} class="whitespace-nowrap">
									<div class="stack horizontal xs items-center">
										{result().eventId ? (
											<a href={calendarEventPage(result().eventId!)}>
												{result().eventName}
											</a>
										) : null}
										{result().tournamentId ? (
											<>
												{result().logoUrl ? (
													<img
														src={smallImageUrl(result().logoUrl!)}
														alt=""
														width={24}
														height={24}
														class="rounded-full"
													/>
												) : null}
												{result().tier ? (
													<TierPill tier={result().tier!} />
												) : null}
												<a
													href={tournamentBracketsPage({
														tournamentId: result().tournamentId!,
													})}
													data-testid="tournament-name-cell"
												>
													{result().eventName}
												</a>
												{result().div ? (
													<span class="text-lighter">({result().div})</span>
												) : null}
											</>
										) : null}
									</div>
								</td>
								<td class="whitespace-nowrap">
									<LocaleTime
										date={result().startsAt}
										options={{
											day: "numeric",
											month: "numeric",
											year: "2-digit",
										}}
									/>
								</td>
								<td>
									<ParticipationPill setResults={result().setResults} />
								</td>
								<td class="whitespace-nowrap">
									<div class="stack horizontal md items-center">
										<SendouPopover
											trigger={
												<SendouButton
													icon={<Users />}
													size="miniscule"
													variant="minimal"
													data-testid="mates-button"
												/>
											}
										>
											<ul
												class={styles.resultsPlayers}
												data-testid={`mates-cell-placement-${i()}`}
											>
												<For
													each={result().mates}
													keyed={(player) =>
														player.name ? player.name : player.id
													}
												>
													{(player) => (
														<li class="flex items-center">
															<UserLink user={player()} />
														</li>
													)}
												</For>
											</ul>
										</SendouPopover>
										{result().tournamentId ? (
											<a
												href={tournamentTeamPage({
													tournamentId: result().tournamentId!,
													tournamentTeamId: result().teamId,
												})}
											>
												{result().teamName}
											</a>
										) : (
											result().teamName
										)}
									</div>
								</td>
							</tr>
						);
					}}
				</For>
			</tbody>
		</Table>
	);
}
