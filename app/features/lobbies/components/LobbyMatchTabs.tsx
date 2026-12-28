import { createEffect, createMemo, Show } from "solid-js";
import { MatchRosterTab } from "~/components/match-page/MatchRosterTab";
import { MatchTabs, TAB_KEYS } from "~/components/match-page/MatchTabs";
import { matchPageSearchParams } from "~/components/match-page/match-page-search-params";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { useSearchParam } from "~/modules/search-params/hooks";
import * as LobbySet from "../core/LobbySet";
import type { LobbySide } from "../lobbies-constants";
import { useLobbyView } from "../lobbies-hooks";
import { LobbyActionTab } from "./LobbyActionTab";
import { LobbyLeaderboardTab } from "./LobbyLeaderboardTab";
import { LobbyResultTab } from "./LobbyResultTab";
import { LobbyRolledWeapons } from "./LobbyRolledWeapons";

type TabKey = (typeof TAB_KEYS)[keyof typeof TAB_KEYS];

export function LobbyMatchTabs() {
	const { t } = useTranslation(["lobbies"]);
	const { data, weapons, currentSet, viewerSide } = useLobbyView();
	useShowRostersOnNewSet(() => currentSet()?.id ?? null);

	const isPlaying = () => {
		const set = currentSet();

		return (
			data().lobby.endedAt === null &&
			set !== null &&
			viewerSide() !== null &&
			!LobbySet.isFinished(set)
		);
	};
	const hasPlayedSets = () =>
		data().sets.some(
			(set) =>
				set.forfeitingSide !== null ||
				set.games.some((game) => game.winnerSide !== null),
		);
	const viewerMustConfirm = () => {
		const set = currentSet();
		const viewer = data().viewer;

		return (
			isPlaying() &&
			set !== null &&
			viewer !== null &&
			LobbySet.canConfirm(set, viewer.id)
		);
	};
	const isSetOngoing = () => {
		const set = currentSet();

		return set !== null && !LobbySet.isFinished(set);
	};

	const tabs = () => {
		const result: TabKey[] = [];
		if (isSetOngoing()) result.push(TAB_KEYS.ROSTERS);
		if (isPlaying()) result.push(TAB_KEYS.ACTION);
		if (hasPlayedSets()) result.push(TAB_KEYS.RESULT);
		if (weapons().leaderboard.length > 0) result.push(TAB_KEYS.LEADERBOARD);

		return result;
	};

	const roster = (side: LobbySide) =>
		(currentSet()?.participants ?? [])
			.filter((participant) => participant.side === side)
			.map((participant) => {
				const lobbyParticipant = data().lobby.participants.find(
					(p) => p.id === participant.id,
				);

				return {
					...participant,
					weaponPool: lobbyParticipant?.weaponPool,
					leaving: lobbyParticipant?.isDroppingAfterSet
						? {
								label: t("lobbies:rosters.leavingAfterSet"),
								explanation: t("lobbies:rosters.leavingAfterSet.explanation", {
									name: participant.username,
								}),
							}
						: undefined,
				};
			});

	const rolledWeapons = (side: LobbySide) => {
		const set = currentSet();

		return set?.rolledWeapons ? (
			<LobbyRolledWeapons
				weapons={set.rolledWeapons[side]}
				isOwnTeam={viewerSide() ? viewerSide() === side : null}
			/>
		) : undefined;
	};

	// created once per change, every read of the elements would create them anew
	const rosterTeams = createMemo(
		() =>
			[
				{
					defaultName: t("lobbies:side.ALPHA"),
					members: roster("ALPHA"),
					headerAside: rolledWeapons("ALPHA"),
				},
				{
					defaultName: t("lobbies:side.BRAVO"),
					members: roster("BRAVO"),
					headerAside: rolledWeapons("BRAVO"),
				},
			] as const,
		{ lazy: true },
	);

	return (
		<Show when={tabs().length > 0}>
			<MatchTabs
				tabs={tabs()}
				alertTabs={viewerMustConfirm() ? [TAB_KEYS.ACTION] : undefined}
				defaultTab={isPlaying() ? TAB_KEYS.ACTION : undefined}
			>
				{isSetOngoing() ? (
					<MatchRosterTab
						minMembersPerTeam={4}
						teams={[rosterTeams()[0], rosterTeams()[1]]}
					/>
				) : null}
				{isPlaying() ? <LobbyActionTab /> : null}
				{hasPlayedSets() ? <LobbyResultTab /> : null}
				{weapons().leaderboard.length > 0 ? <LobbyLeaderboardTab /> : null}
			</MatchTabs>
		</Show>
	);
}

function useShowRostersOnNewSet(currentSetId: () => number | null) {
	const [, setTab] = useSearchParam(matchPageSearchParams, "tab");
	let previousSetId: number | null | undefined;

	createEffect(currentSetId, (setId) => {
		const isFirstRun = previousSetId === undefined;
		const hasChanged = previousSetId !== setId;
		previousSetId = setId;
		if (isFirstRun || !hasChanged) return;

		setTab(TAB_KEYS.ROSTERS);
	});
}
