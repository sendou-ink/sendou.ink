import { createSignal, For, Show } from "solid-js";
import {
	SendouChipRadio,
	SendouChipRadioGroup,
} from "~/components/elements/ChipRadio";
import { SendouTabPanel } from "~/components/elements/Tabs";
import {
	resolveTimelineScoreboard,
	resolveTimelineWeapons,
} from "~/components/match-page/ingested-scoreboard";
import { TAB_KEYS } from "~/components/match-page/MatchTabs";
import {
	MatchTimeline,
	type TimelineMap,
} from "~/components/match-page/MatchTimeline";
import type { IngestedScoreboardTimelines } from "~/features/scanner-ingest/core/Scoreboards";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { databaseTimestampToJavascriptTimestamp } from "~/utils/dates";
import type { LobbyWeaponsData } from "../api/lobby-queries";
import * as queries from "../api/lobby-queries";
import * as LobbySet from "../core/LobbySet";
import { LOBBY_SIDE_TEAM_ID, type LobbySide } from "../lobbies-constants";
import { type LobbySetData, useLobbyView } from "../lobbies-hooks";
import { usersOf } from "./LobbyMatchBanner";
import styles from "./LobbyResultTab.module.css";

/** Timeline of the latest played set, earlier sets selectable. */
export function LobbyResultTab() {
	const { t } = useTranslation(["lobbies"]);
	const { data } = useLobbyView();
	const [selectedSetId, setSelectedSetId] = createSignal<number | null>(null);

	const playedSets = () =>
		data()
			.sets.map((set, i) => ({ set, number: i + 1 }))
			.filter(
				({ set }) =>
					set.forfeitingSide !== null ||
					set.games.some((game) => game.winnerSide !== null),
			)
			.toReversed();
	const selected = () =>
		playedSets().find(({ set }) => set.id === selectedSetId()) ??
		playedSets()[0];

	return (
		<SendouTabPanel id={TAB_KEYS.RESULT}>
			<div class={styles.sets}>
				{playedSets().length > 1 ? (
					<SendouChipRadioGroup wrap>
						<For each={playedSets()} keyed={({ set }) => set.id}>
							{(played) => (
								<SendouChipRadio
									name="lobby-set"
									value={String(played().set.id)}
									checked={played().set.id === selected()?.set.id}
									onChange={() => setSelectedSetId(played().set.id)}
								>
									{t("lobbies:result.set", { number: played().number })}
								</SendouChipRadio>
							)}
						</For>
					</SendouChipRadioGroup>
				) : null}
				<Show when={selected()}>
					{(played) => <SetTimeline set={played().set} />}
				</Show>
			</div>
		</SendouTabPanel>
	);
}

function SetTimeline(props: { set: LobbySetData }) {
	const { t } = useTranslation(["lobbies"]);
	const { data, weapons, lobbyRef } = useLobbyView();
	const loadTimelines = async (mapIndex: number) => {
		const timelines = await queries.lobbyScannedTimelines(
			String(lobbyRef().lobbyId),
			lobbyRef().shareKey,
			props.set.id,
		);

		return timelines.find((map) => map.mapIndex === mapIndex) ?? {};
	};
	const score = () => LobbySet.score(props.set);
	const winner = () => LobbySet.winnerSide(props.set);

	return (
		<>
			<Show when={props.set.forfeitingSide ? winner() : null}>
				{(forfeitWinner) => (
					<p
						class="text-sm text-lighter text-center"
						data-testid="lobby-forfeit-note"
					>
						{t("lobbies:result.forfeit", {
							side: t(`lobbies:side.${forfeitWinner()}`),
						})}
					</p>
				)}
			</Show>
			<MatchTimeline
				teams={{
					alpha: { name: t("lobbies:side.ALPHA") },
					bravo: { name: t("lobbies:side.BRAVO") },
				}}
				score={{ alpha: score().alpha, bravo: score().bravo }}
				isOngoing={
					!LobbySet.isFinished(props.set) && data().lobby.endedAt === null
				}
				maps={timelineMaps({
					set: props.set,
					reportedWeapons: weapons().reportedWeapons,
					ingestedScoreboards: weapons().ingestedScoreboards,
					loadTimelines,
				})}
			/>
		</>
	);
}

function timelineMaps({
	set,
	reportedWeapons,
	ingestedScoreboards,
	loadTimelines,
}: {
	set: LobbySetData;
	reportedWeapons: LobbyWeaponsData["reportedWeapons"];
	ingestedScoreboards: LobbyWeaponsData["ingestedScoreboards"];
	loadTimelines: (mapIndex: number) => Promise<IngestedScoreboardTimelines>;
}): TimelineMap[] {
	const rosters = {
		alpha: usersOf(set, "ALPHA"),
		bravo: usersOf(set, "BRAVO"),
	};

	return set.games.flatMap((game) => {
		if (!game.winnerSide || !game.reportedAt) return [];

		const scoreboard = ingestedScoreboards.find(
			(candidate) =>
				candidate.lobbySetId === set.id && candidate.mapIndex === game.index,
		);
		const weaponsOf = (side: LobbySide) =>
			resolveTimelineWeapons({
				linkedWeapons: rosters[side === "ALPHA" ? "alpha" : "bravo"].map(
					(player) =>
						reportedWeapons.find(
							(weapon) =>
								weapon.lobbySetId === set.id &&
								weapon.mapIndex === game.index &&
								weapon.userId === player.id,
						)?.weaponSplId ?? null,
				),
				ingestedPlayers: scoreboard?.data.players ?? [],
				tournamentTeamId: LOBBY_SIDE_TEAM_ID[side],
			});

		return [
			{
				stageId: game.stageId,
				mode: game.mode,
				timestamp: databaseTimestampToJavascriptTimestamp(game.reportedAt),
				winner: game.winnerSide,
				rosters,
				weapons: { alpha: weaponsOf("ALPHA"), bravo: weaponsOf("BRAVO") },
				scoreboard: resolveTimelineScoreboard(
					scoreboard?.data,
					game.winnerSide === "ALPHA",
					() => loadTimelines(game.index),
				),
			},
		];
	});
}
