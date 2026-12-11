// twin-of: LobbyHeadToHeadGrid.tsx@32f12778069e
import { For, Match, Switch } from "solid-js";
import { Avatar } from "~/components/Avatar";
import { Table } from "~/components/Table";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { CommonUser } from "~/utils/kysely.server";
import * as Leaderboard from "../core/Leaderboard";
import { useLobbyView } from "../lobbies-hooks";
import styles from "./LobbyHeadToHeadGrid.module.css";
import { LobbyPlayer } from "./LobbyPlayer";

/** Every player's set and map record against every other, the row player's point of view. */
export function LobbyHeadToHeadGrid(props: {
	players: Array<Pick<CommonUser, "id" | "avatar" | "username">>;
}) {
	const { t } = useTranslation(["lobbies"]);
	const { data } = useLobbyView();

	const records = () => Leaderboard.headToHead(data.sets);

	return (
		<section class={styles.root}>
			<p class="text-xs text-lighter">
				{t("lobbies:leaderboard.headToHead.explanation")}
			</p>
			<Table noRowHover>
				<thead>
					<tr>
						<th>{t("lobbies:leaderboard.player")}</th>
						<For each={props.players} keyed={(opponent) => opponent.id}>
							{(opponent) => (
								<th class={styles.opponent}>
									<Avatar
										user={opponent()}
										size="xxs"
										alt={opponent().username}
									/>
								</th>
							)}
						</For>
					</tr>
				</thead>
				<tbody>
					<For each={props.players} keyed={(player) => player.id}>
						{(player) => (
							<tr data-testid="lobby-head-to-head-row">
								<td>
									<LobbyPlayer user={player()} />
								</td>
								<For each={props.players} keyed={(opponent) => opponent.id}>
									{(opponent) => (
										<HeadToHeadCell
											record={
												player().id === opponent().id
													? "SELF"
													: records()[player().id]?.[opponent().id]
											}
										/>
									)}
								</For>
							</tr>
						)}
					</For>
				</tbody>
			</Table>
		</section>
	);
}

function HeadToHeadCell(props: {
	record: Leaderboard.HeadToHeadRecord | "SELF" | undefined;
}) {
	const outcome = (record: Leaderboard.HeadToHeadRecord) =>
		record.setWins > record.setLosses
			? "W"
			: record.setWins < record.setLosses
				? "L"
				: "even";

	return (
		<Switch>
			<Match when={props.record === "SELF"}>
				<td class={styles.cell} data-outcome="self" />
			</Match>
			<Match when={!props.record}>
				<td class={styles.cell}>-</td>
			</Match>
			<Match when={typeof props.record === "object" ? props.record : undefined}>
				{(record) => (
					<td class={styles.cell} data-outcome={outcome(record())}>
						<span class={styles.sets}>
							{record().setWins}-{record().setLosses}
						</span>
						<span class={styles.maps}>
							{record().mapWins}-{record().mapLosses}
						</span>
					</td>
				)}
			</Match>
		</Switch>
	);
}
