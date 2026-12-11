// twin-of: CounterPickMapPoolPicker.tsx@7d3614943dec
import { type Accessor, For, Show } from "solid-js";
import { Alert } from "~/components/Alert";
import { MapPool } from "~/features/map-list-generator/core/map-pool";
import { ModeMapPoolPicker } from "~/features/settings/components/ModeMapPoolPicker";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { ModeShort, StageId } from "~/modules/in-game-lists/types";
import { invariant } from "~/utils/invariant";
import * as TeamPick from "../core/TeamPick";
import { useTournament } from "../tournament-context";

export type CounterPickMapPool = Array<{
	mode: ModeShort;
	stageId: StageId;
}>;

/** Picker for the counterpick maps of a team, one picker per mode the tournament is played on. */
export function CounterPickMapPoolPicker(props: {
	mapPool: CounterPickMapPool;
	onChange: (mapPool: CounterPickMapPool) => void;
	disabled?: boolean;
}) {
	const tournament = useTournament();
	const teamPick = () => {
		const settings = tournament().teamPickSettings;
		invariant(settings, "Tournament does not have teams pick maps");
		return settings;
	};

	return (
		<For each={teamPick().modes} keyed={(entry) => entry.mode}>
			{(entry) => (
				<ModeMapPoolPicker
					amountToPick={entry().count}
					mode={entry().mode}
					allowedStages={tournament().mapPool.parsed[entry().mode]}
					pool={props.mapPool
						.filter((map) => map.mode === entry().mode)
						.map((map) => map.stageId)}
					onChange={(stageIds) => {
						const mode = entry().mode;
						props.onChange([
							...props.mapPool.filter((map) => map.mode !== mode),
							...stageIds.map((stageId) => ({ mode, stageId })),
						]);
					}}
					disabled={props.disabled}
				/>
			)}
		</For>
	);
}

/** Validates a counterpick map pool against the tournament being viewed. `mapPool` is an accessor, so is the result. */
export function useCounterPickMapPoolValidationStatus(
	mapPool: Accessor<CounterPickMapPool>,
): Accessor<TeamPick.TeamPoolValidationStatus> {
	const tournament = useTournament();

	return () => {
		const teamPick = tournament().teamPickSettings;
		invariant(teamPick, "Tournament does not have teams pick maps");

		return TeamPick.validateTeamPool({
			mapPool: new MapPool(mapPool()),
			teamPick,
			pool: tournament().mapPool,
		});
	};
}

/** Explains why a counterpick map pool can't be saved. Renders nothing for statuses without an explanation. */
export function MapPoolValidationStatusMessage(props: {
	status: TeamPick.TeamPoolValidationStatus;
}) {
	const { t } = useTranslation(["common"]);
	const tournament = useTournament();

	const explainedStatus = () =>
		props.status === "TOO_MUCH_STAGE_REPEAT" ||
		props.status === "STAGE_REPEAT_IN_SAME_MODE" ||
		props.status === "NOT_IN_POOL"
			? props.status
			: null;

	return (
		<>
			<Show when={explainedStatus()}>
				{(status) => (
					<div class="mt-4">
						<Alert alertClassName="w-max" variation="WARNING" tiny>
							{t(`common:maps.validation.${status()}`, {
								maxStageRepeat: tournament().stageRepeatCap ?? 1,
							})}
						</Alert>
					</div>
				)}
			</Show>
		</>
	);
}
