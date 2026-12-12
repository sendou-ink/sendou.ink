// twin-of: bracket-test.tsx@a0cc6c9f687c
import type { JSX } from "@solidjs/web";
import {
	type Accessor,
	createContext,
	createMemo,
	createSignal,
	For,
} from "solid-js";
import { SendouButton } from "~/components/elements/Button";
import { SendouSwitch } from "~/components/elements/Switch";
import { Input } from "~/components/Input";
import { Label } from "~/components/Label";
import { Main } from "~/components/Main";
import type { Tables } from "~/db/tables";
import {
	TournamentLayoutContext,
	TournamentProvider,
} from "~/features/tournament/tournament-context";
import type { Bracket as BracketType } from "~/features/tournament-bracket/core/Bracket";
import * as Engine from "~/features/tournament-bracket/core/engine";
import type { BracketData } from "~/features/tournament-bracket/core/engine/types";
import type { Tournament as TournamentClass } from "~/features/tournament-bracket/core/Tournament";
import styles from "../bracket-test.module.css";

type FormatType = Tables["TournamentStage"]["type"];

const FORMAT_OPTIONS: { value: FormatType; label: string }[] = [
	{ value: "single_elimination", label: "Single Elim" },
	{ value: "double_elimination", label: "Double Elim" },
	{ value: "round_robin", label: "Round Robin" },
	{ value: "swiss", label: "Swiss" },
];

/** The mock bracket the layout builds, what React Router's outlet context gave the index route. */
export const BracketTestContext = createContext<Accessor<BracketType>>();

export default function BracketTestLayout(props: { children?: JSX.Element }) {
	const [format, setFormat] = createSignal<FormatType>("double_elimination");
	const [teamCount, setTeamCount] = createSignal(8);
	const [bracketExpanded, setBracketExpanded] = createSignal(true);
	const [completedRounds, setCompletedRounds] = createSignal(0);
	const [completedWbRounds, setCompletedWbRounds] = createSignal(0);
	const [completedLbRounds, setCompletedLbRounds] = createSignal(0);

	const isDoubleElim = () => format() === "double_elimination";

	const mock = createMemo(() => {
		const clampedTeamCount = Math.max(2, teamCount());
		const teams = generateTeams(clampedTeamCount);
		const teamIds = teams.map((t) => t.id);

		const data = generateBracketData(format(), teamIds);
		const rounds = countRounds(data, isDoubleElim());

		if (isDoubleElim()) {
			simulateCompletedRoundsBySection(
				data,
				completedWbRounds(),
				completedLbRounds(),
			);
		} else {
			simulateCompletedRounds(
				data,
				Math.min(completedRounds(), rounds.totalRounds),
			);
		}

		const mockTournament = {
			ctx: {
				id: 1,
				name: "Bracket Test",
				isFinalized: 0,
				streamQueue: [],
				teams,
				settings: {
					bracketProgression: [
						{
							name: "Test Bracket",
							type: format(),
							requiresCheckIn: false,
							settings: {},
						},
					],
				},
				bracketProgressionOverrides: [],
			},
			participatedUserIds: new Set(teamIds),
			brackets: [] as unknown[],
			bracketsMeta: [] as unknown[],
			bracketMetaByIdx: () => null,
			teamById: (id: number) => teams.find((t) => t.id === id) ?? null,
			teamMemberOfByUser: () => null,
			isOrganizer: () => false,
			isMatchHeldForCast: () => false,
			castChannelOfMatch: () => null,
			publicStreamQueueEntryByMatchId: () => undefined,
			streamingParticipantIds: [] as number[],
			streams: [] as unknown[],
			isLeague: false,
		};

		const mockBracket = {
			id: 1,
			idx: 0,
			preview: false,
			data,
			type: format(),
			name: "Test Bracket",
			canBeStarted: false,
			tournament: mockTournament,
			settings: format() === "swiss" ? { roundCount: 5 } : null,
			sources: undefined,
			previewSeeding: undefined,
			createdAt: null,
			requiresCheckIn: false,
			startTime: null,
			simulatedMatch: () => undefined,
			matchExitDestinations: () => new Map(),
			liveStandings: [],
			participantTournamentTeamIds: teamIds,
			everyMatchOver: false,
			isUnderground: false,
		} as unknown as BracketType;

		mockTournament.brackets = [mockBracket];

		return {
			...rounds,
			tournament: mockTournament as unknown as TournamentClass,
			bracket: mockBracket,
		};
	});

	return (
		<Main bigger>
			<h1 class="text-lg">Bracket Test</h1>
			<div class={styles.settings}>
				<div class={styles.settingGroup}>
					<Label>Format</Label>
					<div class="stack horizontal sm">
						<For each={FORMAT_OPTIONS}>
							{(opt) => (
								<SendouButton
									variant={format() === opt.value ? undefined : "outlined"}
									size="small"
									onClick={() => setFormat(opt.value)}
								>
									{opt.label}
								</SendouButton>
							)}
						</For>
					</div>
				</div>
				<div class={styles.settingGroup}>
					<Label for="team-count">Teams</Label>
					<Input
						id="team-count"
						type="number"
						min={2}
						max={128}
						value={String(teamCount())}
						onChange={(e) => setTeamCount(Number(e.currentTarget.value))}
						class={styles.teamCountInput}
					/>
				</div>
				{isDoubleElim() ? (
					<>
						<div class={styles.settingGroup}>
							<Label for="completed-wb">Completed WB rounds</Label>
							<Input
								id="completed-wb"
								type="number"
								min={0}
								max={mock().wbRounds}
								value={String(Math.min(completedWbRounds(), mock().wbRounds))}
								onChange={(e) =>
									setCompletedWbRounds(Number(e.currentTarget.value))
								}
								class={styles.teamCountInput}
							/>
						</div>
						<div class={styles.settingGroup}>
							<Label for="completed-lb">Completed LB rounds</Label>
							<Input
								id="completed-lb"
								type="number"
								min={0}
								max={mock().lbRounds}
								value={String(Math.min(completedLbRounds(), mock().lbRounds))}
								onChange={(e) =>
									setCompletedLbRounds(Number(e.currentTarget.value))
								}
								class={styles.teamCountInput}
							/>
						</div>
					</>
				) : (
					<div class={styles.settingGroup}>
						<Label for="completed-rounds">Completed rounds</Label>
						<Input
							id="completed-rounds"
							type="number"
							min={0}
							max={mock().totalRounds}
							value={String(Math.min(completedRounds(), mock().totalRounds))}
							onChange={(e) =>
								setCompletedRounds(Number(e.currentTarget.value))
							}
							class={styles.teamCountInput}
						/>
					</div>
				)}
				<div class={styles.settingGroup}>
					<SendouSwitch
						id="expanded"
						isSelected={bracketExpanded()}
						onChange={setBracketExpanded}
					>
						Expanded
					</SendouSwitch>
				</div>
			</div>
			<TournamentProvider tournament={mock().tournament}>
				<TournamentLayoutContext
					value={{
						bracketExpanded,
						setBracketExpanded,
						friendCodes: () => ({}),
						preparedMaps: () => undefined,
						vods: () => [],
					}}
				>
					<BracketTestContext value={() => mock().bracket}>
						{props.children}
					</BracketTestContext>
				</TournamentLayoutContext>
			</TournamentProvider>
		</Main>
	);
}

function generateTeams(count: number) {
	return Array.from({ length: count }, (_, i) => ({
		id: i + 1,
		name: `Team ${i + 1}`,
		seed: i + 1,
		members: [{ userId: i + 1, username: `Player${i + 1}` }],
		droppedOut: 0,
	}));
}

function countRounds(data: BracketData, isDoubleElim: boolean) {
	const totalRounds = Math.max(...data.round.map((r) => r.number));

	if (!isDoubleElim) return { totalRounds, wbRounds: 0, lbRounds: 0 };

	const wbRounds = data.round.filter((r) => r.section === "winners").length;
	const lbRounds = data.round.filter((r) => r.section === "losers").length;

	return { totalRounds, wbRounds, lbRounds };
}

function simulateCompletedRoundsBySection(
	data: BracketData,
	wbCompleted: number,
	lbCompleted: number,
) {
	const completedRoundIds = new Set<number>();
	for (const round of data.round) {
		if (round.section === "winners" && round.number <= wbCompleted) {
			completedRoundIds.add(round.id);
		}
		if (round.section === "losers" && round.number <= lbCompleted) {
			completedRoundIds.add(round.id);
		}
	}

	markMatchesCompleted(data, completedRoundIds);
}

function simulateCompletedRounds(data: BracketData, completedRounds: number) {
	if (completedRounds <= 0) return;

	const roundsByNumber = new Map<number, number[]>();
	for (const round of data.round) {
		const existing = roundsByNumber.get(round.number) ?? [];
		existing.push(round.id);
		roundsByNumber.set(round.number, existing);
	}

	const completedRoundIds = new Set<number>();
	for (let n = 1; n <= completedRounds; n++) {
		for (const id of roundsByNumber.get(n) ?? []) {
			completedRoundIds.add(id);
		}
	}

	markMatchesCompleted(data, completedRoundIds);
}

function markMatchesCompleted(
	data: BracketData,
	completedRoundIds: Set<number>,
) {
	for (const match of data.match) {
		if (!completedRoundIds.has(match.roundId)) continue;
		// BYE matches
		if (match.opponent1 === null || match.opponent2 === null) continue;

		match.opponent1 = { ...match.opponent1, score: 2 };
		match.opponent2 = { ...match.opponent2, score: 0 };
		match.winnerSide = "opponent1";
	}
}

function generateBracketData(
	format: FormatType,
	teamIds: number[],
): BracketData {
	if (format === "swiss") {
		return Engine.create({
			type: "swiss",
			seeding: teamIds,
			settings: { groupCount: 1, roundCount: 5 },
		});
	}

	const settings =
		format === "single_elimination"
			? { thirdPlaceMatch: false }
			: format === "double_elimination"
				? null
				: { teamsPerGroup: 4 };

	return Engine.create({
		type: format,
		seeding: teamIds,
		settings,
	});
}
