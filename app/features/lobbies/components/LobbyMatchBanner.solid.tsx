// twin-of: LobbyMatchBanner.tsx@44f818ffc55a
import { differenceInMinutes } from "date-fns";
import { Match, Show, Switch } from "solid-js";
import { Flag, Hourglass, Users } from "~/components/icons/lucide";
import {
	IconBanner,
	MatchBanner,
	MatchBannerContainer,
	MatchBannerVotersBadge,
	MultiMatchBanner,
	preloadStageBanners,
} from "~/components/match-page/MatchBanner";
import { MatchBannerBottomRow } from "~/components/match-page/MatchBannerBottomRow";
import { MatchBannerStartedAt } from "~/components/match-page/MatchBannerStartedAt";
import { MatchBannerTimer } from "~/components/match-page/MatchBannerTimer";
import { MatchBannerTopRow } from "~/components/match-page/MatchBannerTopRow";
import { useAutoRerender } from "~/hooks/useAutoRerender";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { databaseTimestampToDate } from "~/utils/dates";
import * as LobbySet from "../core/LobbySet";
import { PLAYERS_PER_SET } from "../lobbies-constants";
import { type LobbySetData, useLobbyView } from "../lobbies-hooks";

export function LobbyMatchBanner() {
	const { t } = useTranslation(["lobbies"]);
	const { data, currentSet, roomMembers, waitlist, joinInfo } = useLobbyView();

	const ongoingSet = () => {
		const set = currentSet();

		return set && !LobbySet.isFinished(set) ? set : null;
	};
	const currentGame = () => {
		const set = ongoingSet();
		if (!set) return null;

		const currentIndex = LobbySet.currentGameIndex(set);
		return currentIndex !== null ? set.games[currentIndex] : null;
	};
	const playableCount = () =>
		roomMembers().filter((member) => !member.isSittingOut).length;
	const isShort = () => playableCount() < PLAYERS_PER_SET;

	preloadStageBanners(() => {
		const set = ongoingSet();
		if (data.lobby.endedAt !== null || !set || !currentGame()) return [];

		return set.games
			.filter((game) => game.winnerSide === null)
			.map((game) => game.stageId);
	});

	return (
		<Switch>
			<Match when={data.lobby.endedAt !== null}>
				<MatchBannerContainer>
					<Show when={currentSet()}>{(set) => <SetTopRow set={set()} />}</Show>
					<IconBanner
						icon={<Flag size={32} />}
						header={t("lobbies:banner.ended")}
						testId="lobby-ended-banner"
					/>
				</MatchBannerContainer>
			</Match>
			<Match when={!ongoingSet()}>
				<MatchBannerContainer>
					<Show when={currentSet()}>{(set) => <SetTopRow set={set()} />}</Show>
					<IconBanner
						icon={isShort() ? <Users size={32} /> : <Hourglass size={32} />}
						header={
							isShort()
								? t("lobbies:banner.waitingForPlayers", {
										count: playableCount(),
										needed: PLAYERS_PER_SET,
									})
								: t("lobbies:banner.nextSet")
						}
						subtitle={
							isShort() && waitlist().length > 0
								? t("lobbies:banner.waitingForPlayers.subtitle")
								: undefined
						}
						joinPool={joinInfo()?.pool}
						joinPass={joinInfo()?.pass}
						testId="lobby-waiting-banner"
					/>
				</MatchBannerContainer>
			</Match>
			<Match when={ongoingSet()}>
				{(set) => (
					<MatchBannerContainer>
						<SetTopRow set={set()} />
						<Show
							when={currentGame()}
							fallback={
								<MultiMatchBanner
									stageIds={set()
										.games.filter((game) => game.winnerSide !== null)
										.map((game) => game.stageId)}
								/>
							}
						>
							{(game) => (
								<MatchBanner
									stageId={game().stageId}
									mode={game().mode}
									screenLegal={!set().noScreen}
									joinPool={joinInfo()?.pool}
									joinPass={joinInfo()?.pass}
								>
									<MatchBannerVotersBadge
										voters={set().participants.filter((participant) =>
											data.currentMapVoterIds.includes(participant.userId),
										)}
									/>
								</MatchBanner>
							)}
						</Show>
						<MatchBannerBottomRow
							games={set().games.map((game) => ({ mode: game.mode }))}
							activeRosters={{
								alpha: usersOf(set(), "ALPHA"),
								bravo: usersOf(set(), "BRAVO"),
							}}
						/>
					</MatchBannerContainer>
				)}
			</Match>
		</Switch>
	);
}

function SetTopRow(props: { set: LobbySetData }) {
	const now = useAutoRerender("ten seconds");

	const score = () => LobbySet.score(props.set);
	const isDecided = () => LobbySet.winnerSide(props.set) !== null;
	const startedAt = () => databaseTimestampToDate(props.set.createdAt);
	const lastReportedAt = () => {
		const timestamp = props.set.games.reduce<number | null>(
			(latest, game) =>
				game.reportedAt && (!latest || game.reportedAt > latest)
					? game.reportedAt
					: latest,
			null,
		);

		return timestamp ? databaseTimestampToDate(timestamp) : null;
	};

	return (
		<MatchBannerTopRow
			score={{
				alpha: score().alpha,
				bravo: score().bravo,
				isFinal: LobbySet.isFinished(props.set),
				count: props.set.bestOf,
				bestOf: true,
			}}
		>
			{isDecided() ? (
				<MatchBannerStartedAt time={startedAt()} endTime={lastReportedAt()} />
			) : (
				<MatchBannerTimer
					time={{
						currentMinutes: Math.max(
							0,
							differenceInMinutes(now(), lastReportedAt() ?? startedAt()),
						),
						totalMinutes: Math.max(0, differenceInMinutes(now(), startedAt())),
					}}
				/>
			)}
		</MatchBannerTopRow>
	);
}

/** The players of the side in the set. */
export function usersOf(set: LobbySetData, side: "ALPHA" | "BRAVO") {
	return set.participants.filter((participant) => participant.side === side);
}
