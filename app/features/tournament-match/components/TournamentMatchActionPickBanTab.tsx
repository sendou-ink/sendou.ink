import {
	MatchActionPickBanTab,
	type PickBanMapOption,
} from "~/components/match-page/MatchActionPickBanTab";
import { useUser } from "~/features/auth/core/user";
import { useTournament } from "~/features/tournament/tournament-context";
import * as PickBan from "~/features/tournament-bracket/core/PickBan";
import { matchSchema } from "~/features/tournament-bracket/tournament-bracket-schemas";
import { useActionSubmit } from "~/hooks/useActionSubmit";
import { modesShort } from "~/modules/in-game-lists/modes";
import type { ModeShort, StageId } from "~/modules/in-game-lists/types";
import type { TournamentMatchLoaderData } from "../loaders/to.$id.matches.$mid.server";
import { type MatchPageTeam, useMatch } from "../match-page-context";
import { UndoReportButton } from "./TournamentMatchActionTab";
import { RequestToButton } from "./TournamentMatchToRequest";

type FromIndicator = NonNullable<PickBanMapOption["picker"]>;

export function TournamentMatchActionPickBanTab(props: {
	data: TournamentMatchLoaderData;
	teams: [MatchPageTeam, MatchPageTeam];
	turnOfResult: PickBan.TurnOfResult;
}) {
	const user = useUser();
	const tournament = useTournament();
	const banPick = useActionSubmit(matchSchema);
	const match = useMatch();

	const pickingTeam = () =>
		props.teams.find((team) => team.id === props.turnOfResult.teamId)!;

	const canPickBan = () => {
		const currentUser = user();

		return (
			tournament().isOrganizer(currentUser) ||
			(currentUser
				? pickingTeam().memberUserIds.includes(currentUser.id)
				: false)
		);
	};

	const sharedActionType = (): "PICK" | "BAN" =>
		props.turnOfResult.action === "PICK" ||
		props.turnOfResult.action === "PICK_NO_MODE_REPEAT" ||
		props.turnOfResult.action === "MODE_PICK"
			? "PICK"
			: "BAN";

	const options = () => {
		const teams = props.teams;
		const turnOfResult = props.turnOfResult;

		const pickBanMapPool = PickBan.mapsListWithLegality({
			toSetMapPool: tournament().organizerPickedMapPool,
			maps: props.data.match.roundMaps,
			mapList: props.data.mapList,
			teams,
			pickerTeamId: turnOfResult.teamId,
			results: props.data.results,
			pickBanEvents: props.data.pickBanEvents,
		});

		const isModeAction =
			turnOfResult.action === "MODE_PICK" || turnOfResult.action === "MODE_BAN";
		const isCustomStageBan =
			props.data.match.roundMaps?.pickBan === "CUSTOM" &&
			turnOfResult.action === "BAN";

		const teamMemberOfByUser = tournament().teamMemberOfByUser(user());
		const isPartOfTheMatch = teams.some(
			(team) => team.id === teamMemberOfByUser?.id,
		);

		const resolveFrom = (
			stageId: StageId,
			mode?: ModeShort,
		): FromIndicator | undefined => {
			if (!isPartOfTheMatch) return undefined;

			const teamOneHas = teams[0].mapPool?.some(
				(map) => map.stageId === stageId && (!mode || map.mode === mode),
			);
			const teamTwoHas = teams[1].mapPool?.some(
				(map) => map.stageId === stageId && (!mode || map.mode === mode),
			);

			if (teamOneHas && teamTwoHas) return "BOTH";
			if (teamOneHas) {
				return teams[0].id === teamMemberOfByUser?.id ? "US" : "THEM";
			}
			if (teamTwoHas) {
				return teams[1].id === teamMemberOfByUser?.id ? "US" : "THEM";
			}
			return undefined;
		};

		return buildPickBanOptions({
			pickBanMapPool,
			isModeAction,
			isCustomStageBan,
			isBan2: props.data.match.roundMaps?.pickBan === "BAN_2",
			resolveFrom,
		});
	};

	return (
		<MatchActionPickBanTab
			options={options()}
			type={sharedActionType()}
			isSubmitting={banPick.state() !== "idle"}
			waitingFor={canPickBan() ? undefined : pickingTeam().name}
			actionButtons={
				<>
					{match.canReportScore() ? (
						<UndoReportButton scoreSum={match.scoreSum()} />
					) : null}
					<RequestToButton data={props.data} />
				</>
			}
			onSubmit={({ map }) => {
				banPick.submit("BAN_PICK", {
					pickBanEventCount: props.data.pickBanEvents.length,
					mode: map.mode ?? undefined,
					stageId: map.stageId ?? undefined,
					mapListIndex: map.nth !== undefined ? map.nth - 1 : undefined,
				});
			}}
		/>
	);
}

function buildPickBanOptions({
	pickBanMapPool,
	isModeAction,
	isCustomStageBan,
	isBan2,
	resolveFrom,
}: {
	pickBanMapPool: ReturnType<typeof PickBan.mapsListWithLegality>;
	isModeAction: boolean;
	isCustomStageBan: boolean;
	isBan2: boolean;
	resolveFrom: (
		stageId: StageId,
		mode?: ModeShort,
	) => FromIndicator | undefined;
}): PickBanMapOption[] {
	const legal = pickBanMapPool.filter((map) => map.isLegal);

	if (isModeAction) {
		const seen = new Set<ModeShort>();
		const uniqueModes: PickBanMapOption[] = [];
		for (const { mode } of legal) {
			if (seen.has(mode)) continue;
			seen.add(mode);
			uniqueModes.push({ mode });
		}
		return uniqueModes.sort(
			(a, b) => modesShort.indexOf(a.mode!) - modesShort.indexOf(b.mode!),
		);
	}

	if (isCustomStageBan) {
		const seen = new Set<StageId>();
		const uniqueStages: PickBanMapOption[] = [];
		for (const { stageId } of legal) {
			if (seen.has(stageId)) continue;
			seen.add(stageId);
			uniqueStages.push({ stageId, picker: resolveFrom(stageId) });
		}
		return uniqueStages.sort((a, b) => a.stageId! - b.stageId!);
	}

	return pickBanMapPool
		.map((map, mapListIndex) => ({
			map,
			// a BAN_2 round's pool is its map list
			nth: isBan2 ? mapListIndex + 1 : undefined,
		}))
		.filter(({ map }) => map.isLegal)
		.sort((a, b) => {
			const modeDiff =
				modesShort.indexOf(a.map.mode) - modesShort.indexOf(b.map.mode);
			if (modeDiff !== 0) return modeDiff;
			return a.map.stageId - b.map.stageId || (a.nth ?? 0) - (b.nth ?? 0);
		})
		.map(({ map, nth }) => ({
			stageId: map.stageId,
			mode: map.mode,
			picker: resolveFrom(map.stageId, map.mode),
			...(nth ? { nth } : {}),
		}));
}
