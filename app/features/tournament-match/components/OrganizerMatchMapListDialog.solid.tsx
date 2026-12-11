// twin-of: OrganizerMatchMapListDialog.tsx@51c00392ceb4
import type { TFunction } from "i18next";
import * as R from "remeda";
import { createSignal, For, Show } from "solid-js";
import { SendouButton } from "~/components/elements/Button";
import { SendouDialog } from "~/components/elements/Dialog";
import { Map as MapIcon } from "~/components/icons/lucide";
import { useTournament } from "~/features/tournament/tournament-context";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { TournamentMatchLoaderData } from "../loaders/to.$id.matches.$mid.server";
import { type MatchPageTeam, useMatch } from "../match-page-context";
import { pickInfoText } from "../tournament-match-utils";

export function OrganizerMatchMapListDialog(props: {
	data: TournamentMatchLoaderData;
}) {
	const match = useMatch();

	const bothTeams = (): [MatchPageTeam, MatchPageTeam] | null => {
		const [teamOne, teamTwo] = match.teams();

		return teamOne && teamTwo ? [teamOne, teamTwo] : null;
	};

	return (
		<Show when={bothTeams()}>
			{(teams) => <MapListDialog data={props.data} teams={teams()} />}
		</Show>
	);
}

function MapListDialog(props: {
	data: TournamentMatchLoaderData;
	teams: [MatchPageTeam, MatchPageTeam];
}) {
	const { t } = useTranslation(["game-misc", "tournament"]);
	const [isOpen, setIsOpen] = createSignal(false);
	const tournament = useTournament();

	const bannedMaps = () =>
		props.data.mapList?.filter((map) => map.bannedByTournamentTeamId);

	const playableSlots = () =>
		R.times(
			Math.max(
				props.data.mapList?.length ?? 0,
				props.data.match.roundMaps?.count ?? 0,
			),
			(i) => ({ key: i, map: props.data.mapList?.[i] }),
		).filter(({ map }) => !map?.bannedByTournamentTeamId);

	return (
		<>
			<SendouDialog
				heading={`${props.teams[0].name} vs. ${props.teams[1].name}`}
				isOpen={isOpen()}
				onClose={() => setIsOpen(false)}
				class="w-max"
			>
				<div class="mt-2">
					<For each={playableSlots()} keyed={(slot) => slot.key}>
						{(slot, slotIndex) => (
							<Show
								when={slot().map}
								fallback={
									<div>
										{slotIndex() + 1}){" "}
										<span class="text-lighter text-xs italic">Counterpick</span>
									</div>
								}
							>
								{(map) => (
									<div>
										{slotIndex() + 1}) {t(`game-misc:MODE_LONG_${map().mode}`)}{" "}
										on {t(`game-misc:STAGE_${map().stageId}`)}{" "}
										<span class="text-lighter text-xs italic ml-1">
											{pickInfoText({
												t: t as unknown as TFunction<["tournament"]>,
												teams: props.teams,
												map: map(),
											})}
										</span>
									</div>
								)}
							</Show>
						)}
					</For>
				</div>
				<Show when={bannedMaps()?.length ? bannedMaps() : null}>
					{(banned) => (
						<div class="mt-2">
							<h3 class="text-sm">Banned maps</h3>
							<div class="text-xs">
								<For each={banned()}>
									{(map) => (
										<div>
											{t(`game-misc:MODE_LONG_${map.mode}`)} on{" "}
											{t(`game-misc:STAGE_${map.stageId}`)}{" "}
											<span class="italic text-lighter">
												by{" "}
												{
													tournament().teamById(map.bannedByTournamentTeamId!)
														?.name
												}
											</span>
										</div>
									)}
								</For>
							</div>
						</div>
					)}
				</Show>
			</SendouDialog>
			<SendouButton
				variant="outlined"
				size="small"
				icon={<MapIcon />}
				onClick={() => setIsOpen(true)}
			>
				Show maplist
			</SendouButton>
		</>
	);
}
