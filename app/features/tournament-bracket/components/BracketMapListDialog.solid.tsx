// twin-of: BracketMapListDialog.tsx@2e1b1b1a46c4
import * as R from "remeda";
import {
	type Accessor,
	createMemo,
	createSignal,
	createUniqueId,
	For,
	Repeat,
	Show,
	untrack,
} from "solid-js";
import { SendouDatePicker } from "~/components/elements/DatePicker";
import { SendouDialog } from "~/components/elements/Dialog";
import {
	SendouSelect,
	SendouSelectItem,
	SendouSelectItemSection,
	searchContains,
} from "~/components/elements/Select";
import { SendouSwitch } from "~/components/elements/Switch";
import { ModeImage, StageImage } from "~/components/Image";
import { InfoPopover } from "~/components/InfoPopover";
import { Input } from "~/components/Input";
import {
	Link as LinkIcon,
	Minus,
	MousePointerClick,
	Plus,
	RefreshCcw,
	Unlink,
} from "~/components/icons/lucide";
import { Label } from "~/components/Label";
import { LocaleTime } from "~/components/LocaleTime";
import { SubmitButton } from "~/components/SubmitButton";
import type { CustomPickBanFlow, TournamentRoundMaps } from "~/db/tables-json";
import { calendarEditPage } from "~/features/calendar/calendar-urls";
import { useTournamentPreparedMaps } from "~/features/tournament/routes/to.$id";
import { TOURNAMENT } from "~/features/tournament/tournament-constants";
import { useTournament } from "~/features/tournament/tournament-context";
import type {
	BracketData,
	RoundData,
} from "~/features/tournament-bracket/core/engine/types";
import * as PickBan from "~/features/tournament-bracket/core/PickBan";
import * as LeagueScheduling from "~/features/tournament-match/core/LeagueScheduling";
import { useFetcher } from "~/glue/fetcher";
import { useFormAction } from "~/glue/form-action";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { modesShort } from "~/modules/in-game-lists/modes";
import type { ModeShort, StageId } from "~/modules/in-game-lists/types";
import { invariant } from "~/utils/invariant";
import { assertUnreachable } from "~/utils/types";
import { SendouButton } from "../../../components/elements/Button";
import { logger } from "../../../utils/logger";
import type { Bracket } from "../core/Bracket";
import * as Engine from "../core/engine";
import * as PreparedMaps from "../core/PreparedMaps";
import { getRounds } from "../core/rounds";
import type { Tournament } from "../core/Tournament";
import {
	type BracketMapCounts,
	generateTournamentRoundMaplist,
	roundSetKey,
	type TournamentRoundMapList,
} from "../core/toMapList";
import { bracketSchema } from "../tournament-bracket-schemas";
import { isEliminationType } from "../tournament-bracket-utils";
import styles from "./BracketMapListDialog.module.css";
import { CustomFlowBuilder } from "./CustomFlowBuilder";

export function BracketMapListDialog(props: {
	close: () => void;
	bracket: Bracket;
	bracketIdx: number;
	isPreparing?: boolean;
}) {
	const { t } = useTranslation(["common", "tournament"]);
	const fetcher = useFetcher();
	const formAction = useFormAction(() => undefined);
	const tournament = useTournament();
	const untrimmedPreparedMaps = useBracketPreparedMaps(() => props.bracketIdx);

	const bracketTeamsCount = () =>
		props.bracket.participantTournamentTeamIds.length;

	const preparedMaps = () =>
		!props.isPreparing && isEliminationType(props.bracket.type)
			? // we are about to start bracket, "trim" prepared map for actual
				PreparedMaps.trimPreparedEliminationMaps({
					preparedMaps: untrimmedPreparedMaps(),
					teamCount: bracketTeamsCount(),
					bracket: props.bracket,
				})
			: untrimmedPreparedMaps();

	// a one-time snapshot like React's state initializers: the tournament revalidating must not reset the selections
	const initial = untrack(() => {
		const initialPreparedMaps = preparedMaps();

		const eliminationTeamCount = (() => {
			if (initialPreparedMaps?.eliminationTeamCount) {
				return initialPreparedMaps.eliminationTeamCount;
			}

			if (props.isPreparing) {
				return PreparedMaps.eliminationTeamCountPrefill({
					tournament: tournament(),
					bracketIdx: props.bracketIdx,
				});
			}

			if (
				props.bracket.type !== "single_elimination" &&
				props.bracket.type !== "double_elimination"
			) {
				return null;
			}

			return PreparedMaps.eliminationTeamCountOptions({
				type: props.bracket.type,
				currentCount: bracketTeamsCount(),
			})[0].max;
		})();

		const thirdPlaceMatchLinked = (() => {
			if (
				!Engine.thirdPlaceMatchLinkable({
					type: props.bracket.type,
					settings: props.bracket.settings,
					participantsCount: eliminationTeamCount ?? 2,
				})
			) {
				return true; // default to true if not applicable or elimination team count not yet set (initial state)
			}

			if (!initialPreparedMaps?.maps) {
				return true;
			}

			// infer default from whether finals and third place match have different maps
			const finalsMaps = initialPreparedMaps.maps
				.filter((map) => map.section === "winners")
				.sort((a, b) => b.roundId - a.roundId)[0];
			const thirdPlaceMaps = initialPreparedMaps.maps.find(
				(map) => map.section === "finals",
			);

			if (!finalsMaps?.list || !thirdPlaceMaps?.list) {
				logger.error(
					"Expected both finals and third place match maps to be defined",
				);
				return true;
			}

			return (
				finalsMaps.count === thirdPlaceMaps.count &&
				finalsMaps.pickBan === thirdPlaceMaps.pickBan &&
				finalsMaps.list.every(
					(map, i) =>
						map.mode === thirdPlaceMaps.list![i].mode &&
						map.stageId === thirdPlaceMaps.list![i].stageId,
				)
			);
		})();

		const patterns = new Map<number, string>();
		const countType: TournamentRoundMaps["type"] =
			initialPreparedMaps?.maps[0].type ?? "BEST_OF";

		const initialBracketData = props.isPreparing
			? teamCountAdjustedBracketData({
					bracket: props.bracket,
					teamCount: eliminationTeamCount ?? 2,
				})
			: PreparedMaps.mapListData(props.bracket.data);

		const maps: TournamentRoundMapList = initialPreparedMaps
			? new Map(initialPreparedMaps.maps.map((map) => [map.roundId, map]))
			: generateTournamentRoundMaplist({
					mapCounts: props.bracket.defaultRoundBestOfs(initialBracketData),
					roundsWithPickBan: new Set(),
					pool: tournament().mapPool.dbList,
					teamsPickMaps: tournament().teamsPrePickMaps,
					rounds: initialBracketData.round,
					type: props.bracket.type,
					pickBanStyle: null,
					patterns,
					countType,
				});

		return {
			eliminationTeamCount,
			thirdPlaceMatchLinked,
			patterns,
			countType,
			maps,
			playableAts: new Map(
				initialPreparedMaps?.maps.map((map) => [
					map.roundId,
					map.isPlayableAt ?? null,
				]) ?? [],
			),
			isSettingRoundsIndividually:
				props.bracket.type === "swiss" &&
				!roundsShareSettings(Array.from(maps.values())),
			pickBanStyle:
				Array.from(maps.values()).find((round) => round.pickBan)?.pickBan ??
				"COUNTERPICK",
			customFlow:
				initialPreparedMaps?.maps.find((m) => m.customFlow)?.customFlow ?? null,
		};
	});

	const [eliminationTeamCount, setEliminationTeamCount] = createSignal<
		number | null
	>(initial.eliminationTeamCount);
	const [thirdPlaceMatchLinked, setThirdPlaceMatchLinked] = createSignal(
		initial.thirdPlaceMatchLinked,
	);
	const [patterns, setPatterns] = createSignal(initial.patterns);
	const [countType, setCountType] = createSignal<TournamentRoundMaps["type"]>(
		initial.countType,
	);
	const [maps, setMaps] = createSignal<TournamentRoundMapList>(initial.maps);
	// leagues: when each round's sets become playable, entered next to its maps
	const [playableAts, setPlayableAts] = createSignal<
		Map<number, number | null>
	>(initial.playableAts);
	const [isRealtime, setIsRealtime] = createSignal(false);
	const [isSettingRoundsIndividually, setIsSettingRoundsIndividually] =
		createSignal(initial.isSettingRoundsIndividually);
	const [pickBanStyle, setPickBanStyle] = createSignal<
		NonNullable<TournamentRoundMaps["pickBan"]>
	>(initial.pickBanStyle);
	const [customFlow, setCustomFlow] = createSignal<CustomPickBanFlow | null>(
		initial.customFlow,
	);
	const [hoveredMap, setHoveredMap] = createSignal<string | null>(null);

	const bracketData = createMemo(() =>
		props.isPreparing
			? teamCountAdjustedBracketData({
					bracket: props.bracket,
					teamCount: eliminationTeamCount() ?? 2,
				})
			: PreparedMaps.mapListData(props.bracket.data),
	);
	const rounds = () => bracketData().round;
	const defaultRoundBestOfs = createMemo(() =>
		props.bracket.defaultRoundBestOfs(bracketData()),
	);
	const hasPlayableAts = () => tournament().isLeague && !isRealtime();

	const roundsWithPickBan = createMemo(
		() =>
			new Set(
				Array.from(maps().entries())
					.filter(([, round]) => round.pickBan)
					.map(([roundId]) => roundId),
			),
	);

	const mapCounts = createMemo(() =>
		inferMapCounts({
			bracket: props.bracket,
			data: bracketData(),
			tournamentRoundMapList: maps(),
		}),
	);

	const regenerate = (
		overrides: Partial<
			Parameters<typeof generateTournamentRoundMaplist>[0]
		> = {},
	) =>
		generateTournamentRoundMaplist({
			mapCounts: mapCounts(),
			rounds: rounds(),
			roundsWithPickBan: roundsWithPickBan(),
			pickBanStyle: pickBanStyle(),
			patterns: patterns(),
			countType: countType(),
			pool: tournament().mapPool.dbList,
			teamsPickMaps: tournament().teamsPrePickMaps,
			type: props.bracket.type,
			...overrides,
		});

	const roundsWithNames = createMemo(() =>
		roundsWithNamesFor({
			bracketType: props.bracket.type,
			bracketData: bracketData(),
			roundIds: Array.from(maps().keys()),
			thirdPlaceMatchLinked: thirdPlaceMatchLinked(),
		}),
	);

	const mapCountsWithGlobalCount = (newCount: number) => {
		const newMap = new Map(defaultRoundBestOfs());

		for (const [roundSet, value] of newMap.entries()) {
			const newRoundSetMap: typeof value = new Map(value);
			for (const [roundNumber, roundValue] of value.entries()) {
				newRoundSetMap.set(roundNumber, { ...roundValue, count: newCount });
			}

			newMap.set(roundSet, newRoundSetMap);
		}

		return newMap;
	};

	const mapCountsWithGlobalPickBanStyle = (
		newPickBanStyle: TournamentRoundMaps["pickBan"],
	): Set<number> => {
		if (!newPickBanStyle) {
			return new Set();
		}

		const newRoundsWithPickBan = new Set(roundsWithPickBan());

		for (const round of roundsWithNames()) {
			newRoundsWithPickBan.add(round.id);
		}

		return newRoundsWithPickBan;
	};

	const validateNoDecreasingCount = () => {
		// swiss rounds are not a progression, each round's count is the TO's call
		if (props.bracket.type === "swiss") return true;

		for (const roundSetCounts of mapCounts().values()) {
			let roundPreviousValue = 0;
			for (const [, roundValue] of Array.from(roundSetCounts.entries()).sort(
				(a, b) => a[0] - b[0],
			)) {
				if (roundPreviousValue > roundValue.count) {
					return false;
				}

				roundPreviousValue = roundValue.count;
			}
		}

		// grands need at least as many maps as winners final (different sections)
		if (props.bracket.type === "double_elimination") {
			const sectionCounts = (section: RoundData["section"]) =>
				rounds()
					.filter((round) => round.section === section)
					.flatMap(
						(round) =>
							mapCounts().get(roundSetKey(round))?.get(round.number) ?? [],
					);
			const grandsCounts = sectionCounts("finals");
			const winnersCounts = sectionCounts("winners");
			const maxWinnersCount = Math.max(...winnersCounts.map((c) => c.count));

			if (grandsCounts.some(({ count }) => count < maxWinnersCount)) {
				return false;
			}
		}

		return true;
	};

	const validateCustomFlow = () => {
		if (pickBanStyle() !== "CUSTOM") return true;
		if (roundsWithPickBan().size === 0) return true;
		const flow = customFlow();
		if (!flow) return false;

		return (
			PickBan.validateCustomFlowSection(flow.preSet, "preSet").length === 0 &&
			PickBan.validateCustomFlowSection(flow.postGame, "postGame").length === 0
		);
	};

	const lacksToSetMapPool = () =>
		tournament().ctx.toSetMapPool.length === 0 &&
		tournament().ctx.mapPickingStyle === "TO";

	const isGroupFormat = () =>
		props.bracket.type === "round_robin" || props.bracket.type === "swiss";
	const globalSelections = () =>
		isGroupFormat() && !isSettingRoundsIndividually();

	const validateCustomFlowRoundsSelected = () => {
		if (globalSelections()) return true;
		if (pickBanStyle() !== "CUSTOM") return true;
		if (!customFlow()) return true;

		return roundsWithPickBan().size > 0;
	};

	const handleSettingRoundsIndividuallyChange = (isSelected: boolean) => {
		setIsSettingRoundsIndividually(isSelected);
		if (isSelected || roundsShareSettings(Array.from(maps().values()))) return;

		const firstRound = maps().get(roundsWithNames()[0].id);
		invariant(firstRound, "Expected first round maps to be defined");

		setMaps(
			regenerate({
				mapCounts: mapCountsWithGlobalCount(firstRound.count),
				roundsWithPickBan: firstRound.pickBan
					? mapCountsWithGlobalPickBanStyle(pickBanStyle())
					: new Set(),
			}),
		);
	};

	const needsToPickEliminationTeamCount = () =>
		isEliminationType(props.bracket.type) && !eliminationTeamCount();

	const roundMapsInput = () =>
		Array.from(maps().entries()).map(([key, value]) => ({
			...value,
			roundId: key,
			section: rounds().find((r) => r.id === key)?.section ?? null,
			type: countType(),
			customFlow: value.pickBan === "CUSTOM" ? customFlow() : undefined,
			isPlayableAt: hasPlayableAts()
				? (playableAts().get(key) ?? null)
				: undefined,
		}));

	const roundMapsOf = (roundId: number) => {
		const roundMaps = maps().get(roundId);
		invariant(roundMaps, "Expected maps to be defined");

		return roundMaps;
	};

	const onPickBanStyleChange = (
		newPickBanStyle: NonNullable<TournamentRoundMaps["pickBan"]>,
	) => {
		const previousPickBanStyle = pickBanStyle();
		let newRoundsWithPickBan = roundsWithPickBan();
		if (globalSelections()) {
			newRoundsWithPickBan = mapCountsWithGlobalPickBanStyle(newPickBanStyle);
		}

		setPickBanStyle(newPickBanStyle);

		const noPickBanSetBeforeOrAfter =
			!roundsWithPickBan().size && !newRoundsWithPickBan.size;
		const switchedFromCounterpickToAnother =
			(previousPickBanStyle === "COUNTERPICK" &&
				newPickBanStyle === "COUNTERPICK_MODE_REPEAT_OK") ||
			(previousPickBanStyle === "COUNTERPICK_MODE_REPEAT_OK" &&
				newPickBanStyle === "COUNTERPICK");

		// both counterpick styles generate the same map list, so the
		// TO's maps are kept — but the rounds still have to carry the
		// new style, as that is what gets submitted
		if (switchedFromCounterpickToAnother) {
			setMaps(
				new Map(
					Array.from(maps().entries()).map(([roundId, round]) => [
						roundId,
						round.pickBan ? { ...round, pickBan: newPickBanStyle } : round,
					]),
				),
			);
			return;
		}

		if (!noPickBanSetBeforeOrAfter) {
			setMaps(
				regenerate({
					roundsWithPickBan: newRoundsWithPickBan,
					pickBanStyle: newPickBanStyle,
				}),
			);
		}
	};

	const onCountChange = (roundId: number, newCount: number) => {
		if (globalSelections()) {
			const newMapCounts = mapCountsWithGlobalCount(newCount);
			setMaps(regenerate({ mapCounts: newMapCounts }));
			return;
		}

		const newMapCounts = new Map(mapCounts());
		const bracketRound = rounds().find((r) => r.id === roundId);
		invariant(bracketRound, "Expected round to be defined");

		const roundSetInfo = newMapCounts.get(roundSetKey(bracketRound));
		invariant(roundSetInfo, "Expected round set info to be defined");
		const oldMapInfo = roundSetInfo.get(bracketRound.number);
		invariant(oldMapInfo, "Expected map info to be defined");

		roundSetInfo.set(bracketRound.number, {
			...oldMapInfo,
			count: newCount,
		});

		const newMap = regenerate({
			mapCounts: newMapCounts,
		}).get(roundId);

		setMaps(new Map(maps()).set(roundId, newMap!));
	};

	const onPickBanChange = (roundId: number, hasPickBan: boolean) => {
		if (globalSelections()) {
			const newRoundsWithPickBan = hasPickBan
				? mapCountsWithGlobalPickBanStyle(pickBanStyle())
				: new Set<number>();

			setMaps(
				regenerate({
					roundsWithPickBan: newRoundsWithPickBan,
				}),
			);
			return;
		}

		const newRoundsWithPickBan = new Set(roundsWithPickBan());
		if (hasPickBan) {
			newRoundsWithPickBan.add(roundId);
		} else {
			newRoundsWithPickBan.delete(roundId);
		}

		const newMap = regenerate({
			roundsWithPickBan: newRoundsWithPickBan,
		}).get(roundId);

		setMaps(new Map(maps()).set(roundId, newMap!));
	};

	const setEliminationCount = (newCount: number | null) => {
		if (!newCount) {
			setEliminationTeamCount(null);
			return;
		}

		const newBracketData = teamCountAdjustedBracketData({
			bracket: props.bracket,
			teamCount: newCount,
		});

		setMaps(
			regenerate({
				mapCounts: props.bracket.defaultRoundBestOfs(newBracketData),
				rounds: newBracketData.round,
			}),
		);
		setEliminationTeamCount(newCount);
	};

	return (
		<SendouDialog
			heading={`Maplist selection (${props.bracket.name})`}
			isOpen
			onClose={props.close}
			isFullScreen
		>
			<form
				method="post"
				action={formAction()}
				class={styles.container}
				onSubmit={(event) => {
					event.preventDefault();
					// React Router's fetcher went to "loading" once the action was done, which closed the dialog
					void fetcher
						.submit(new FormData(event.currentTarget, event.submitter), {
							method: "post",
						})
						.finally(() => props.close());
				}}
			>
				<input type="hidden" name="bracketIdx" value={props.bracketIdx} />
				<input
					type="hidden"
					name="thirdPlaceMatchLinked"
					value={thirdPlaceMatchLinked() ? "on" : "off"}
				/>
				<input
					type="hidden"
					name="isRealtime"
					value={isRealtime() ? "on" : "off"}
				/>
				<input
					type="hidden"
					name="maps"
					value={JSON.stringify(roundMapsInput())}
				/>
				{props.isPreparing && isEliminationType(props.bracket.type) ? (
					<input
						type="hidden"
						name="eliminationTeamCount"
						value={eliminationTeamCount() ?? -1}
					/>
				) : null}
				<div>
					<Show when={preparedMaps()}>
						{(prepared) => (
							<div class="text-xs text-center text-lighter">
								Prepared by{" "}
								{authorIdToUsername(tournament(), prepared().authorId)} @{" "}
								<LocaleTime
									date={prepared().createdAt}
									options={{
										day: "numeric",
										month: "numeric",
										year: "numeric",
										hour: "numeric",
										minute: "2-digit",
									}}
									inline
								/>
							</div>
						)}
					</Show>
				</div>
				{lacksToSetMapPool() ? (
					<div>
						You need to select map pool in the{" "}
						<a href={calendarEditPage(tournament().ctx.eventId)}>
							tournament settings
						</a>{" "}
						before bracket can be started
					</div>
				) : (
					<>
						<div class="stack horizontal items-start justify-between">
							<div class="stack horizontal lg flex-wrap">
								{props.isPreparing && isEliminationType(props.bracket.type) ? (
									<EliminationTeamCountSelect
										type={
											props.bracket.type as PreparedMaps.EliminationBracketType
										}
										count={eliminationTeamCount()}
										realCount={bracketTeamsCount()}
										setCount={setEliminationCount}
									/>
								) : null}
								{!needsToPickEliminationTeamCount() ? (
									<PickBanSelect
										pickBanStyle={pickBanStyle()}
										isOneModeOnly={tournament().modesIncluded.length === 1}
										onPickBanStyleChange={onPickBanStyleChange}
									/>
								) : null}
								{isGroupFormat() ? (
									<GlobalCountTypeSelect
										defaultValue={countType()}
										onSetCountType={setCountType}
									/>
								) : null}
								{props.bracket.type === "swiss" ? (
									<InfoSwitch
										id="set-rounds-individually"
										label={t("tournament:mapList.setRoundsIndividually")}
										info={t("tournament:mapList.setRoundsIndividuallyInfo")}
										isSelected={isSettingRoundsIndividually()}
										onChange={handleSettingRoundsIndividuallyChange}
										testId="set-rounds-individually-switch"
									/>
								) : null}
								{tournament().modesIncluded.length > 1 &&
								!needsToPickEliminationTeamCount() ? (
									<PatternInputs
										patterns={patterns()}
										mapCounts={mapCounts()}
										onPatternsChange={setPatterns}
									/>
								) : null}
								{tournament().isLeague && !props.isPreparing ? (
									<InfoSwitch
										id="is-realtime"
										label={t("tournament:mapList.realtime")}
										info={t("tournament:mapList.realtimeInfo")}
										isSelected={isRealtime()}
										onChange={setIsRealtime}
										testId="realtime-switch"
									/>
								) : null}
							</div>
							{tournament().mapPool.length > 0 &&
							!needsToPickEliminationTeamCount() ? (
								<SendouButton
									size="small"
									icon={<RefreshCcw />}
									variant="outlined"
									class={styles.rerollButton}
									onClick={() => setMaps(regenerate())}
								>
									{tournament().teamsPrePickMaps
										? t("tournament:mapList.rerollModeOrder")
										: t("tournament:mapList.rerollAllMaps")}
								</SendouButton>
							) : null}
						</div>
						{pickBanStyle() === "CUSTOM" &&
						!needsToPickEliminationTeamCount() ? (
							<CustomFlowBuilder
								value={customFlow()}
								onChange={setCustomFlow}
							/>
						) : null}
						{needsToPickEliminationTeamCount() ? (
							<div class="text-center text-lg font-bold my-24">
								Pick the expected teams count above to prepare maps
								<div class="text-lighter text-sm">
									Tip: if uncertain, overestimate the team count. <br /> The
									system can remove unnecessary rounds, but if you choose too
									few, you'll need to repick all the maps.
								</div>
							</div>
						) : (
							<>
								<div class={styles.roundsGrid}>
									<For each={roundsWithNames()} keyed={(round) => round.id}>
										{(round) => (
											<RoundMapList
												name={round().name}
												maps={roundMapsOf(round().id)}
												playableAt={
													hasPlayableAts()
														? {
																value: playableAts().get(round().id) ?? null,
																onChange: (value) =>
																	setPlayableAts(
																		new Map(playableAts()).set(
																			round().id,
																			value,
																		),
																	),
															}
														: undefined
												}
												onHoverMap={setHoveredMap}
												unlink={
													props.bracket.type === "single_elimination" &&
													thirdPlaceMatchLinked() === true &&
													round().name ===
														TOURNAMENT.ROUND_NAMES
															.FINALS_THIRD_PLACE_MATCH_UNIFIED
														? () => setThirdPlaceMatchLinked(false)
														: undefined
												}
												link={
													props.bracket.type === "single_elimination" &&
													thirdPlaceMatchLinked() === false &&
													round().name ===
														TOURNAMENT.ROUND_NAMES.THIRD_PLACE_MATCH
														? () => setThirdPlaceMatchLinked(true)
														: undefined
												}
												hoveredMap={hoveredMap()}
												onCountChange={(newCount) =>
													onCountChange(round().id, newCount)
												}
												onPickBanChange={(hasPickBan) =>
													onPickBanChange(round().id, hasPickBan)
												}
												onRoundMapListChange={(newRoundMaps) => {
													const newMaps = new Map(maps());
													newMaps.set(round().id, newRoundMaps);
													setMaps(newMaps);
												}}
											/>
										)}
									</For>
								</div>
								{!validateNoDecreasingCount() ? (
									<div class="mt-4 text-warning text-center">
										Invalid selection: tournament progression decreases in map
										count
									</div>
								) : !LeagueScheduling.playableAtsAreAscending(
										roundMapsInput(),
									) ? (
									<div class="mt-4 text-warning text-center">
										Invalid selection: a round is playable before the round
										preceding it
									</div>
								) : !validateCustomFlow() ? (
									<div class="mt-4 text-warning text-center">
										Invalid selection: custom pick/ban flow is invalid
									</div>
								) : !validateCustomFlowRoundsSelected() ? (
									<div class="mt-4 text-warning text-center">
										Custom flow is configured but no rounds have pick/ban
										enabled
									</div>
								) : (
									<SubmitButton
										testId="confirm-finalize-bracket-button"
										schema={bracketSchema}
										_action={
											props.isPreparing ? "PREPARE_MAPS" : "START_BRACKET"
										}
										class="mx-auto mt-4"
									>
										{props.isPreparing
											? t("common:actions.save")
											: "Start the bracket"}
									</SubmitButton>
								)}
							</>
						)}
					</>
				)}
			</form>
		</SendouDialog>
	);
}

function inferMapCounts({
	bracket,
	data,
	tournamentRoundMapList,
}: {
	bracket: Bracket;
	data: BracketData;
	tournamentRoundMapList: TournamentRoundMapList;
}) {
	const result: BracketMapCounts = new Map();
	const defaultBestOfs = bracket.defaultRoundBestOfs(data);

	for (const round of data.round) {
		const key = roundSetKey(round);
		if (!defaultBestOfs.get(key)?.has(round.number)) continue;

		const count = tournamentRoundMapList.get(round.id)?.count;

		// skip rounds in RR and Swiss that don't have maps (only one group has maps)
		if (typeof count !== "number") {
			continue;
		}

		result.set(
			key,
			new Map(result.get(key)).set(round.number, {
				count,
				// "best of" / "play all" is per bracket for now, might be per round in the future
				type: "BEST_OF",
			}),
		);
	}

	invariant(result.size > 0, "Expected result to be defined");

	return result;
}

function roundsShareSettings(rounds: Array<Omit<TournamentRoundMaps, "type">>) {
	return rounds.every(
		(round) =>
			round.count === rounds[0].count && round.pickBan === rounds[0].pickBan,
	);
}

function useBracketPreparedMaps(bracketIdx: Accessor<number>) {
	const prepared = useTournamentPreparedMaps();
	const tournament = useTournament();

	return () =>
		PreparedMaps.resolvePreparedForTheBracket({
			bracketIdx: bracketIdx(),
			preparedByBracket: prepared(),
			tournament: tournament(),
		});
}

function authorIdToUsername(tournament: Tournament, authorId: number) {
	if (tournament.ctx.author.id === authorId) {
		return tournament.ctx.author.username;
	}

	return (
		tournament.ctx.staff.find((staff) => staff.id === authorId)?.username ??
		tournament.ctx.organization?.members.find(
			(member) => member.userId === authorId,
		)?.username ??
		"???"
	);
}

function teamCountAdjustedBracketData({
	bracket,
	teamCount,
}: {
	bracket: Bracket;
	teamCount: number;
}) {
	switch (bracket.type) {
		case "swiss":
			// always has the same amount of rounds even if 0 participants
			return bracket.data;
		case "round_robin":
			// full bracket (no bye round) even if registration is underway
			return bracket.generateMatchesData(
				R.times(
					bracket.settings?.teamsPerGroup ??
						TOURNAMENT.RR_DEFAULT_TEAM_COUNT_PER_GROUP,
					(i) => i + 1,
				),
			);
		case "single_elimination":
		case "double_elimination":
			// groups share map lists
			return PreparedMaps.mapListData(
				bracket.generateMatchesData(R.times(teamCount, (i) => i + 1)),
			);
	}
}

function EliminationTeamCountSelect(props: {
	type: PreparedMaps.EliminationBracketType;
	count: number | null;
	realCount: number;
	setCount: (count: number | null) => void;
}) {
	const options = () =>
		PreparedMaps.eliminationTeamCountOptions({
			type: props.type,
			// prepared for count can be below the current team count e.g. when some registered teams are not expected to play
			currentCount: Math.min(props.realCount, props.count ?? props.realCount),
		});

	return (
		<div>
			<Label for="elimination-team-count">Expected teams</Label>
			<select
				id="elimination-team-count"
				onChange={(e) =>
					props.setCount(
						e.currentTarget.value === "" ? null : Number(e.currentTarget.value),
					)
				}
			>
				<option value="" selected={props.count === null}>
					Select count
				</option>
				<For each={options()} keyed={(teamCountRange) => teamCountRange.max}>
					{(teamCountRange) => (
						<option
							value={teamCountRange().max}
							selected={teamCountRange().max === props.count}
						>
							{teamCountRange().min === teamCountRange().max
								? teamCountRange().min
								: `${teamCountRange().min}-${teamCountRange().max}`}
						</option>
					)}
				</For>
			</select>
		</div>
	);
}

function InfoSwitch(props: {
	id: string;
	label: string;
	info: string;
	isSelected: boolean;
	onChange: (isSelected: boolean) => void;
	testId: string;
}) {
	return (
		<div>
			<div class="stack horizontal xs items-center">
				<Label for={props.id}>{props.label}</Label>
				<InfoPopover tiny class={styles.infoPopover}>
					{props.info}
				</InfoPopover>
			</div>
			<SendouSwitch
				id={props.id}
				isSelected={props.isSelected}
				onChange={props.onChange}
				data-testid={props.testId}
			/>
		</div>
	);
}

function GlobalCountTypeSelect(props: {
	defaultValue: TournamentRoundMaps["type"];
	onSetCountType: (type: TournamentRoundMaps["type"]) => void;
}) {
	return (
		<div>
			<Label for="count-type">Count type</Label>
			<select
				id="count-type"
				onChange={(e) =>
					props.onSetCountType(
						e.currentTarget.value as TournamentRoundMaps["type"],
					)
				}
			>
				<option value="BEST_OF" selected={props.defaultValue === "BEST_OF"}>
					Best of
				</option>
				<option value="PLAY_ALL" selected={props.defaultValue === "PLAY_ALL"}>
					Play all
				</option>
			</select>
		</div>
	);
}

const PICK_BAN_SELECT_TEXT: Record<PickBan.Type, string> = {
	COUNTERPICK: "Counterpick",
	COUNTERPICK_MODE_REPEAT_OK: "Counterpick (mode repeat allowed)",
	BAN_2: "Ban 2",
	CUSTOM: "Custom",
};

function PickBanSelect(props: {
	pickBanStyle: NonNullable<TournamentRoundMaps["pickBan"]>;
	isOneModeOnly: boolean;
	onPickBanStyleChange: (
		pickBanStyle: NonNullable<TournamentRoundMaps["pickBan"]>,
	) => void;
}) {
	// selection doesn't make sense for one mode only tournaments as you have to repeat the mode
	const availableTypes = () =>
		PickBan.types.filter(
			(type) => !props.isOneModeOnly || type !== "COUNTERPICK_MODE_REPEAT_OK",
		);

	return (
		<div>
			<div class="stack horizontal xs items-center">
				<MousePointerClick class="w-4" />
				<Label for="pick-ban-style">Pick/ban style</Label>
			</div>
			<select
				class={styles.pickBanSelect}
				id="pick-ban-style"
				onChange={(e) =>
					props.onPickBanStyleChange(
						e.currentTarget.value as NonNullable<
							TournamentRoundMaps["pickBan"]
						>,
					)
				}
			>
				<For each={availableTypes()}>
					{(type) => (
						<option value={type} selected={type === props.pickBanStyle}>
							{PICK_BAN_SELECT_TEXT[type]}
						</option>
					)}
				</For>
			</select>
		</div>
	);
}

const serializedMapMode = (
	map: NonNullable<TournamentRoundMaps["list"]>[number],
) => `${map.mode}-${map.stageId}`;

function RoundMapList(props: {
	name: string;
	maps: Omit<TournamentRoundMaps, "type">;
	/** Leagues: when the round's sets become playable. */
	playableAt?: {
		value: number | null;
		onChange: (value: number | null) => void;
	};
	onHoverMap: (map: string | null) => void;
	onCountChange: (count: number) => void;
	onPickBanChange: (hasPickBan: boolean) => void;
	onRoundMapListChange: (maps: Omit<TournamentRoundMaps, "type">) => void;
	unlink?: () => void;
	link?: () => void;
	hoveredMap: string | null;
}) {
	const { t } = useTranslation(["forms"]);
	const playableAtId = createUniqueId();
	const minCount = TOURNAMENT.AVAILABLE_BEST_OF[0];
	const maxCount = TOURNAMENT.AVAILABLE_BEST_OF.at(-1)!;

	const rowCount = () =>
		props.maps.pickBan === "BAN_2" ? props.maps.count + 2 : props.maps.count;

	return (
		<div>
			<h3>{props.name}</h3>
			<Show when={props.playableAt}>
				{(playableAt) => (
					<div class={styles.playableAt}>
						<Label for={playableAtId}>
							{t("forms:labels.roundPlayableFrom")}
						</Label>
						<SendouDatePicker
							id={playableAtId}
							granularity="day"
							value={
								playableAt().value !== null
									? LeagueScheduling.playableDate(playableAt().value!)
									: null
							}
							onChange={(value) =>
								playableAt().onChange(
									value ? LeagueScheduling.playableAtFromDate(value) : null,
								)
							}
						/>
					</div>
				)}
			</Show>
			<div class={styles.roundControls}>
				<button
					type="button"
					class={styles.roundButton}
					onClick={() =>
						props.onCountChange(Math.max(minCount, props.maps.count - 2))
					}
					disabled={props.maps.count <= minCount}
				>
					<Minus />
				</button>
				<div
					class={[styles.roundButton, styles.roundButtonNumber]}
					data-testid="round-map-count"
				>
					{props.maps.count}
				</div>
				<button
					type="button"
					class={styles.roundButton}
					onClick={() =>
						props.onCountChange(Math.min(maxCount, props.maps.count + 2))
					}
					disabled={props.maps.count >= maxCount}
					data-testid="increase-map-count-button"
				>
					<Plus />
				</button>
				<div class={styles.roundControlsDivider} />
				<button
					type="button"
					class={[
						styles.roundButton,
						{ [styles.roundButtonActive]: Boolean(props.maps.pickBan) },
					]}
					onClick={() => props.onPickBanChange(!props.maps.pickBan)}
					title="Toggle counterpick/ban"
				>
					<MousePointerClick />
				</button>
				{props.unlink ? (
					<button
						type="button"
						class={styles.roundButton}
						onClick={() => props.unlink?.()}
						title="Enter finals and 3rd place match separately"
						data-testid="unlink-finals-3rd-place-match-button"
					>
						<Unlink />
					</button>
				) : null}
				{props.link ? (
					<button
						type="button"
						class={styles.roundButton}
						onClick={() => props.link?.()}
						title="Link finals and 3rd place match to use the same maps"
						data-testid="link-finals-3rd-place-match-button"
					>
						<LinkIcon />
					</button>
				) : null}
			</div>
			<ol class="pl-0">
				{props.maps.pickBan === "CUSTOM" ? (
					<Repeat count={props.maps.count}>
						{(i) => (
							<MysteryRow number={i + 1} isCounterpicks={false} isCustomFlow />
						)}
					</Repeat>
				) : (
					<Repeat count={rowCount()}>
						{(i) => (
							<RoundMapListRow
								index={i}
								maps={props.maps}
								onHoverMap={props.onHoverMap}
								hoveredMap={props.hoveredMap}
								onRoundMapListChange={props.onRoundMapListChange}
							/>
						)}
					</Repeat>
				)}
			</ol>
		</div>
	);
}

/** The `index`th row of a round's map list: a set map, a mode the teams pick the map of, or what is decided later. */
function RoundMapListRow(props: {
	index: number;
	maps: Omit<TournamentRoundMaps, "type">;
	onHoverMap: (map: string | null) => void;
	hoveredMap: string | null;
	onRoundMapListChange: (maps: Omit<TournamentRoundMaps, "type">) => void;
}) {
	const isTeamsPick = () => !props.maps.list && props.index === 0;
	const isCounterpicks = () =>
		!isTeamsPick() && props.maps.pickBan === "COUNTERPICK";

	return (
		<Show
			when={props.maps.list?.[props.index]}
			fallback={
				<Show
					when={props.maps.modes?.[props.index]}
					fallback={
						<MysteryRow
							number={props.index + 1}
							isCounterpicks={isCounterpicks()}
						/>
					}
				>
					{(mode) => (
						<ModeListRow
							mode={mode()}
							number={props.index + 1}
							isCounterpicks={isCounterpicks()}
							onModeChange={(newMode) => {
								props.onRoundMapListChange({
									...props.maps,
									modes: props.maps.modes?.map((m, j) =>
										props.index === j ? newMode : m,
									),
								});
							}}
						/>
					)}
				</Show>
			}
		>
			{(map) => (
				<MapListRow
					map={map()}
					number={props.index + 1}
					onHoverMap={props.onHoverMap}
					hoveredMap={props.hoveredMap}
					onMapChange={(newMap) => {
						props.onRoundMapListChange({
							...props.maps,
							list: props.maps.list?.map((m, j) =>
								props.index === j ? newMap : m,
							),
						});
					}}
				/>
			)}
		</Show>
	);
}

function MapListRow(props: {
	map: NonNullable<TournamentRoundMaps["list"]>[number];
	number: number;
	onHoverMap: (map: string | null) => void;
	hoveredMap: string | null;
	onMapChange: (map: NonNullable<TournamentRoundMaps["list"]>[number]) => void;
}) {
	const { t } = useTranslation(["common", "game-misc"]);
	const tournament = useTournament();

	const items = createMemo(() =>
		modesShort.flatMap((mode) => {
			const mapsForMode = tournament().ctx.toSetMapPool.filter(
				(m) => m.mode === mode,
			);

			if (mapsForMode.length === 0) return [];

			return [
				{
					key: mode,
					modeLabel: t(`game-misc:MODE_LONG_${mode}`),
					maps: mapsForMode.map((m) => ({
						id: serializedMapMode(m),
						mode,
						stageId: m.stageId,
						name: t(`game-misc:STAGE_${m.stageId}`),
					})),
				},
			];
		}),
	);

	const isHighlighted = () => serializedMapMode(props.map) === props.hoveredMap;

	return (
		<li
			class={[
				styles.mapListRow,
				{ [styles.mapListRowHighlighted]: isHighlighted() },
			]}
			onMouseEnter={() => props.onHoverMap(serializedMapMode(props.map))}
			onMouseLeave={() => props.onHoverMap(null)}
		>
			<span
				class={[
					"text-sm font-semi-bold",
					isHighlighted() ? "text-theme" : "text-lighter",
				]}
			>
				{props.number}.
			</span>
			<SendouSelect
				aria-label="Map"
				items={items()}
				selectedKey={serializedMapMode(props.map)}
				onSelectionChange={(key) => {
					if (key === null) return;
					const [mode, stageId] = String(key).split("-");
					props.onMapChange({
						mode: mode as ModeShort,
						stageId: Number(stageId) as StageId,
					});
				}}
				search={{
					placeholder: t("common:forms.stageSearch.search.placeholder"),
				}}
				filter={(textValue, inputValue) =>
					mapSearchFilter(textValue, inputValue, searchContains)
				}
				class={styles.mapRowSelect}
				popoverClassName={styles.mapRowSelectPopover}
			>
				{(group: ReturnType<typeof items>[number]) => (
					<SendouSelectItemSection heading={group.modeLabel}>
						<For each={group.maps} keyed={(m) => m.id}>
							{(m) => (
								<SendouSelectItem
									id={m().id}
									textValue={`${m().mode} ${m().name}`}
								>
									<div class={styles.mapSelectItem}>
										<ModeImage mode={m().mode} size={20} />
										<StageImage
											stageId={m().stageId}
											height={20}
											class="rounded-sm"
										/>
										<span>{m().name}</span>
									</div>
								</SendouSelectItem>
							)}
						</For>
					</SendouSelectItemSection>
				)}
			</SendouSelect>
		</li>
	);
}

/**
 * Map search filter with an optional mode prefix: "sz" matches every Splat Zones map, "sz crab" those
 * whose stage name contains "crab", no prefix matches the stage name. `textValue` is `"${modeShort} ${stageName}"`.
 */
function mapSearchFilter(
	textValue: string,
	inputValue: string,
	contains: (string: string, substring: string) => boolean,
) {
	const separatorIndex = textValue.indexOf(" ");
	const mode = textValue.slice(0, separatorIndex);
	const stageName = textValue.slice(separatorIndex + 1);

	const trimmedInput = inputValue.trim();
	const firstSpaceIndex = trimmedInput.indexOf(" ");
	const firstWord =
		firstSpaceIndex === -1
			? trimmedInput
			: trimmedInput.slice(0, firstSpaceIndex);

	const matchedMode = modesShort.find(
		(m) => m.toLowerCase() === firstWord.toLowerCase(),
	);

	if (!matchedMode) {
		return contains(stageName, trimmedInput);
	}

	if (mode !== matchedMode) return false;

	const restQuery =
		firstSpaceIndex === -1
			? ""
			: trimmedInput.slice(firstSpaceIndex + 1).trim();

	if (restQuery === "") return true;

	return contains(stageName, restQuery);
}

/** A team picked slot: the mode is fixed here, the map comes from the teams' picks at match time. */
function ModeListRow(props: {
	mode: ModeShort;
	number: number;
	isCounterpicks: boolean;
	onModeChange: (mode: ModeShort) => void;
}) {
	const { t } = useTranslation(["game-misc", "tournament"]);
	const tournament = useTournament();

	const items = createMemo(() =>
		tournament().modesIncluded.map((m) => ({
			id: m,
			name: t(`game-misc:MODE_LONG_${m}`),
		})),
	);

	return (
		<li class={styles.mapListRow}>
			<span class="text-sm text-lighter font-semi-bold">{props.number}.</span>
			<SendouSelect
				aria-label="Mode"
				items={items()}
				selectedKey={props.mode}
				onSelectionChange={(key) => {
					if (key === null) return;
					props.onModeChange(String(key) as ModeShort);
				}}
				class={styles.mapRowSelect}
			>
				{(item: ReturnType<typeof items>[number]) => (
					<SendouSelectItem id={item.id} textValue={item.name}>
						<div class={styles.mapSelectItem}>
							<ModeImage mode={item.id} size={20} title={item.name} />
							<div class={styles.stagePlaceholder}>?</div>
							<span class={{ "text-accent": props.isCounterpicks }}>
								{props.isCounterpicks
									? t("tournament:pickInfo.counterpick")
									: t("tournament:mapList.teamsPick")}
							</span>
						</div>
					</SendouSelectItem>
				)}
			</SendouSelect>
		</li>
	);
}

function MysteryRow(props: {
	number: number;
	isCounterpicks: boolean;
	isCustomFlow?: boolean;
}) {
	const { t } = useTranslation(["tournament"]);

	return (
		<li class={styles.mapListRow}>
			<div
				class={[
					"stack horizontal items-center xs text-lighter",
					{ "text-accent": props.isCounterpicks },
				]}
			>
				<span class="text-lg">{props.number}.</span>
				{props.isCustomFlow
					? t("tournament:mapList.customFlow")
					: props.isCounterpicks
						? t("tournament:pickInfo.counterpick")
						: t("tournament:mapList.teamsPick")}
			</div>
		</li>
	);
}

function PatternInputs(props: {
	patterns: Map<number, string>;
	mapCounts: BracketMapCounts;
	onPatternsChange: (patterns: Map<number, string>) => void;
}) {
	const sortedCounts = () => {
		const uniqueCounts = new Set<number>();
		for (const roundSetCounts of props.mapCounts.values()) {
			for (const { count } of roundSetCounts.values()) {
				uniqueCounts.add(count);
			}
		}

		return Array.from(uniqueCounts).sort((a, b) => a - b);
	};

	return (
		<div>
			<div class="stack horizontal xs items-center">
				<Label>Mode patterns</Label>
				<InfoPopover tiny class={styles.infoPopover}>
					<div>Control the mode selection with a pattern. Examples:</div>
					<div class={styles.patternExample}>
						<code class={styles.patternCode}>*SZ*</code>
						<span class={styles.patternExplanation}>Any, SZ, any mode</span>
					</div>
					<div class={styles.patternExample}>
						<code class={styles.patternCode}>SZ*RM</code>
						<span class={styles.patternExplanation}>SZ, any, RM</span>
					</div>
					<div class={styles.patternExample}>
						<code class={styles.patternCode}>[TC]</code>
						<span class={styles.patternExplanation}>Must include TC</span>
					</div>
					<div class={styles.patternExample}>
						<code class={styles.patternCode}>[RM!]</code>
						<span class={styles.patternExplanation}>
							RM in guaranteed spots
						</span>
					</div>
					<div class={styles.patternExample}>
						<code class={styles.patternCode}>[TC]*SZ*</code>
						<span class={styles.patternExplanation}>
							TC once + every 2nd is SZ
						</span>
					</div>
				</InfoPopover>
			</div>
			<div class="stack horizontal xs">
				<For each={sortedCounts()}>
					{(count) => (
						<Input
							class={styles.patternInput}
							leftAddon={`Bo${count}`}
							value={props.patterns.get(count) ?? ""}
							placeholder="[TC]*SZ*"
							onChange={(e) => {
								const newPatterns = new Map(props.patterns);
								if (e.currentTarget.value) {
									newPatterns.set(count, e.currentTarget.value);
								} else {
									newPatterns.delete(count);
								}
								props.onPatternsChange(newPatterns);
							}}
						/>
					)}
				</For>
			</div>
		</div>
	);
}

function roundsWithNamesFor({
	bracketType,
	bracketData,
	roundIds,
	thirdPlaceMatchLinked,
}: {
	bracketType: Bracket["type"];
	bracketData: Parameters<typeof getRounds>[0]["bracketData"];
	roundIds: number[];
	thirdPlaceMatchLinked: boolean;
}) {
	if (bracketType === "round_robin" || bracketType === "swiss") {
		return roundIds.map((roundId, i) => {
			return {
				id: roundId,
				name: `Round ${i + 1}`,
			};
		});
	}

	if (bracketType === "double_elimination") {
		const winners = getRounds({ type: "winners", bracketData });
		const losers = getRounds({ type: "losers", bracketData });

		return [...winners, ...losers];
	}

	if (bracketType === "single_elimination") {
		const singleElimRounds = getRounds({ type: "single", bracketData });

		const hasThirdPlaceMatch = singleElimRounds.some(
			(round) => round.section === "finals",
		);

		if (!thirdPlaceMatchLinked || !hasThirdPlaceMatch) return singleElimRounds;

		return singleElimRounds
			.filter((round) => round.section !== "finals")
			.map((round) =>
				round.name === "Finals"
					? {
							...round,
							name: TOURNAMENT.ROUND_NAMES.FINALS_THIRD_PLACE_MATCH_UNIFIED,
						}
					: round,
			);
	}

	assertUnreachable(bracketType);
}
