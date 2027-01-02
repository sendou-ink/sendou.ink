import { createMemo, createSignal, createUniqueId, For } from "solid-js";
import { SendouButton } from "~/components/elements/Button";
import {
	SendouChipRadio,
	SendouChipRadioGroup,
} from "~/components/elements/ChipRadio";
import { SendouDialog } from "~/components/elements/Dialog";
import { useTournament } from "~/features/tournament/tournament-context";
import * as CheckIn from "~/features/tournament-bracket/core/CheckIn";
import type { TournamentTeamFull } from "~/features/tournament-bracket/core/Tournament.server";
import * as CSV from "~/modules/csv";
import { instantToDate } from "~/utils/dates";
import { downloadBlob, downloadCsv } from "~/utils/download";
import { SENDOU_INK_BASE_URL, teamPage, userPage } from "~/utils/urls";
import styles from "./ExportDialog.module.css";

const EXPORT_FORMATS = ["list", "csv"] as const;
const EXPORT_STATUSES = ["all", "checkedIn", "notCheckedIn"] as const;
const EXPORT_SORTS = ["name", "seed", "registration"] as const;
const EXPORT_ROSTERS = ["full", "captains"] as const;

type ExportFormat = (typeof EXPORT_FORMATS)[number];
type ExportStatus = (typeof EXPORT_STATUSES)[number];
type ExportSort = (typeof EXPORT_SORTS)[number];
type ExportRoster = (typeof EXPORT_ROSTERS)[number];

const FORMAT_LABELS: Record<ExportFormat, string> = {
	list: "List",
	csv: "CSV",
};
const ROSTER_LABELS: Record<ExportRoster, string> = {
	full: "Full roster",
	captains: "Captains only",
};
const STATUS_LABELS: Record<ExportStatus, string> = {
	all: "All teams",
	checkedIn: "Checked in only",
	notCheckedIn: "Not checked in",
};
const SORT_LABELS: Record<ExportSort, string> = {
	name: "Name",
	seed: "Seed",
	registration: "Registration time",
};

const TEAM_FIELDS = [
	"teamName",
	"seed",
	"registeredAt",
	"checkInStatus",
	"teamPageUrl",
] as const;
const MEMBER_FIELDS = [
	"memberUsername",
	"memberInGameName",
	"memberDiscord",
	"memberProfileUrl",
] as const;
type ExportField =
	| (typeof TEAM_FIELDS)[number]
	| (typeof MEMBER_FIELDS)[number];

const FIELD_LABELS: Record<ExportField, string> = {
	teamName: "Team",
	seed: "Seed",
	registeredAt: "Registration time",
	checkInStatus: "Check-in",
	teamPageUrl: "Team page URL",
	memberUsername: "Username",
	memberInGameName: "In-game name",
	memberDiscord: "Discord mention",
	memberProfileUrl: "Profile URL",
};

const DEFAULT_FIELDS: ExportField[] = [
	"teamName",
	"seed",
	"checkInStatus",
	"memberUsername",
];

export function ExportDialog(props: {
	close: () => void;
	teams: TournamentTeamFull[];
	memberDiscordIds: Record<number, string>;
}) {
	const tournament = useTournament();

	const [format, setFormat] = createSignal<ExportFormat>("list");
	const [status, setStatus] = createSignal<ExportStatus>("all");
	const [bracketIdx, setBracketIdx] = createSignal(0);
	const [sort, setSort] = createSignal<ExportSort>("seed");
	const [roster, setRoster] = createSignal<ExportRoster>("full");
	const [fields, setFields] = createSignal<Set<ExportField>>(
		new Set(DEFAULT_FIELDS),
	);

	const toggleField = (field: ExportField) =>
		setFields((prev) => {
			const next = new Set(prev);
			if (next.has(field)) {
				next.delete(field);
			} else {
				next.add(field);
			}
			return next;
		});

	const checkInBracketIdxs = () => {
		const selectedBracket = tournament().bracketsMeta[bracketIdx()];

		return selectedBracket.requiresCheckIn && !selectedBracket.isStartingBracket
			? CheckIn.sharedBracketIdxs(
					bracketIdx(),
					tournament().ctx.settings.bracketProgression,
				)
			: null;
	};
	const teams = createMemo(() =>
		scopedAndSortedTeams({
			teams: props.teams,
			status: status(),
			sort: sort(),
			checkInBracketIdxs: checkInBracketIdxs(),
			bracketParticipantIds: new Set(
				tournament().eligibleTeamIdsOfBracket(bracketIdx()),
			),
		}),
	);
	const content = createMemo(() =>
		buildContent({
			teams: teams(),
			memberDiscordIds: props.memberDiscordIds,
			format: format(),
			fields: fields(),
			captainsOnly: roster() === "captains",
			checkInBracketIdxs: checkInBracketIdxs(),
			checkedInLabel: "Checked in",
			notCheckedInLabel: "Not checked in",
		}),
	);
	const nothingToExportReason = () =>
		teams().length === 0
			? "No teams match the selected bracket and status"
			: fields().size === 0 || !content()
				? "Nothing to export with the selected fields"
				: null;

	const onDownload = () => {
		handleDownload({
			filename: `participants.${format() === "csv" ? "csv" : "txt"}`,
			content: content(),
			format: format(),
		});
		props.close();
	};

	return (
		<SendouDialog heading="Export participants" onClose={props.close}>
			<div class="stack md">
				<RadioRow
					label="Format"
					value={format()}
					onChange={setFormat}
					options={EXPORT_FORMATS.map((value) => ({
						value,
						label: FORMAT_LABELS[value],
					}))}
				/>

				<div class="stack sm">
					<div class="text-sm font-bold">Fields</div>
					<div class={styles.fieldGrid}>
						{[...TEAM_FIELDS, ...MEMBER_FIELDS].map((field) => (
							<label class={styles.fieldLabel}>
								<input
									type="checkbox"
									checked={fields().has(field)}
									onChange={() => toggleField(field)}
								/>
								{FIELD_LABELS[field]}
							</label>
						))}
					</div>
				</div>

				<RadioRow
					label="Roster"
					value={roster()}
					onChange={setRoster}
					options={EXPORT_ROSTERS.map((value) => ({
						value,
						label: ROSTER_LABELS[value],
					}))}
				/>

				{tournament().bracketsMeta.length > 1 ? (
					<RadioRow
						label="Bracket"
						value={String(bracketIdx())}
						onChange={(value) => setBracketIdx(Number(value))}
						options={tournament().bracketsMeta.map((bracket, idx) => ({
							value: String(idx),
							label: bracket.name || `#${idx}`,
						}))}
					/>
				) : null}

				<RadioRow
					label="Status"
					value={status()}
					onChange={setStatus}
					options={EXPORT_STATUSES.map((value) => ({
						value,
						label: STATUS_LABELS[value],
					}))}
				/>

				<RadioRow
					label="Sort by"
					value={sort()}
					onChange={setSort}
					options={EXPORT_SORTS.map((value) => ({
						value,
						label: SORT_LABELS[value],
					}))}
				/>

				<div class="stack sm items-center">
					<SendouButton
						onClick={onDownload}
						isDisabled={nothingToExportReason() !== null}
					>
						Download
					</SendouButton>
					{nothingToExportReason() ? (
						<div class="text-sm text-error">{nothingToExportReason()}</div>
					) : null}
				</div>
			</div>
		</SendouDialog>
	);
}

function RadioRow<T extends string>(props: {
	label: string;
	value: T;
	onChange: (value: T) => void;
	options: ReadonlyArray<{ value: T; label: string }>;
}) {
	const groupName = createUniqueId();

	return (
		<div class="stack sm">
			<div class="text-sm font-bold">{props.label}</div>
			<SendouChipRadioGroup wrap>
				<For each={props.options} keyed={(option) => option.value}>
					{(option) => (
						<SendouChipRadio
							name={groupName}
							value={option().value}
							checked={props.value === option().value}
							onChange={(newValue) => props.onChange(newValue as T)}
						>
							{option().label}
						</SendouChipRadio>
					)}
				</For>
			</SendouChipRadioGroup>
		</div>
	);
}

/** `checkInBracketIdxs` null = the bracket uses the event-level check-in */
function hasActiveCheckIn(
	team: TournamentTeamFull,
	checkInBracketIdxs: number[] | null,
) {
	if (checkInBracketIdxs) {
		return CheckIn.isCheckedInToBrackets(team.checkIns, checkInBracketIdxs);
	}

	const eventLevel = team.checkIns.filter(
		(checkIn) => checkIn.bracketIdx === null,
	);
	return (
		eventLevel.some((checkIn) => !checkIn.isCheckOut) &&
		!eventLevel.some((checkIn) => checkIn.isCheckOut)
	);
}

/** @internal */
export function scopedAndSortedTeams({
	teams,
	status,
	sort,
	checkInBracketIdxs,
	bracketParticipantIds,
}: {
	teams: TournamentTeamFull[];
	status: ExportStatus;
	sort: ExportSort;
	checkInBracketIdxs: number[] | null;
	bracketParticipantIds: Set<number>;
}) {
	const filtered = teams.filter((team) => {
		if (!bracketParticipantIds.has(team.id)) {
			return false;
		}
		switch (status) {
			case "checkedIn":
				return hasActiveCheckIn(team, checkInBracketIdxs);
			case "notCheckedIn":
				return !hasActiveCheckIn(team, checkInBracketIdxs);
			default:
				return true;
		}
	});

	return [...filtered].sort((a, b) => {
		switch (sort) {
			case "name":
				return a.name.localeCompare(b.name);
			case "registration":
				return Temporal.Instant.compare(a.createdAt, b.createdAt);
			default: {
				const aSeed = a.seed ?? Number.POSITIVE_INFINITY;
				const bSeed = b.seed ?? Number.POSITIVE_INFINITY;
				if (aSeed !== bSeed) return aSeed - bSeed;
				return Temporal.Instant.compare(a.createdAt, b.createdAt);
			}
		}
	});
}

function teamFieldValue(
	team: TournamentTeamFull,
	field: (typeof TEAM_FIELDS)[number],
	opts: {
		checkedInLabel: string;
		notCheckedInLabel: string;
		checkInBracketIdxs: number[] | null;
	},
) {
	switch (field) {
		case "teamName":
			return team.name;
		case "seed":
			return team.seed !== null ? String(team.seed) : "";
		case "registeredAt":
			return instantToDate(team.createdAt).toISOString();
		case "checkInStatus":
			return hasActiveCheckIn(team, opts.checkInBracketIdxs)
				? opts.checkedInLabel
				: opts.notCheckedInLabel;
		case "teamPageUrl":
			return team.team?.customUrl
				? `${SENDOU_INK_BASE_URL}${teamPage(team.team.customUrl)}`
				: "";
	}
}

function memberFieldValue(
	member: TournamentTeamFull["members"][number],
	field: (typeof MEMBER_FIELDS)[number],
	memberDiscordIds: Record<number, string>,
) {
	switch (field) {
		case "memberUsername":
			return member.username;
		case "memberInGameName":
			return member.inGameName ?? "";
		case "memberDiscord":
			return memberDiscordIds[member.userId]
				? `<@${memberDiscordIds[member.userId]}>`
				: "";
		case "memberProfileUrl":
			return `${SENDOU_INK_BASE_URL}${userPage({ ...member, id: member.userId })}`;
	}
}

function buildContent({
	teams,
	memberDiscordIds,
	format,
	fields,
	captainsOnly,
	checkInBracketIdxs,
	checkedInLabel,
	notCheckedInLabel,
}: {
	teams: TournamentTeamFull[];
	memberDiscordIds: Record<number, string>;
	format: ExportFormat;
	fields: Set<ExportField>;
	captainsOnly: boolean;
	checkInBracketIdxs: number[] | null;
	checkedInLabel: string;
	notCheckedInLabel: string;
}) {
	const teamFields = TEAM_FIELDS.filter((field) => fields.has(field));
	const memberFields = MEMBER_FIELDS.filter((field) => fields.has(field));
	const membersOf = (team: TournamentTeamFull) =>
		captainsOnly
			? team.members.filter((member) => member.role === "OWNER")
			: team.members;
	const labelOpts = {
		checkedInLabel,
		notCheckedInLabel,
		checkInBracketIdxs,
	};

	if (format === "csv") {
		const maxRoster = Math.max(
			0,
			...teams.map((team) => membersOf(team).length),
		);

		const header = [
			...teamFields.map((field) => FIELD_LABELS[field]),
			...Array.from({ length: maxRoster }).flatMap((_, i) =>
				memberFields.map((field) => `Player ${i + 1} ${FIELD_LABELS[field]}`),
			),
		];

		const rows = teams.map((team) => {
			const teamValues = teamFields.map((field) =>
				teamFieldValue(team, field, labelOpts),
			);
			const teamMembers = membersOf(team);
			const memberValues = Array.from({ length: maxRoster }).flatMap((_, i) => {
				const member = teamMembers[i];
				return memberFields.map((field) =>
					member ? memberFieldValue(member, field, memberDiscordIds) : "",
				);
			});
			return [...teamValues, ...memberValues];
		});

		return CSV.serialize([header, ...rows]);
	}

	// list: members grouped under each team; without member fields a plain list of team names, without
	// team fields a tight flat list of members (e.g. captains-only + Discord mention)
	const hasMemberFields = memberFields.length > 0;
	const groupByTeam = teamFields.length > 0;

	const entries = teams.map((team) => {
		const teamLine = teamFields
			.map((field) => teamFieldValue(team, field, labelOpts))
			.filter(Boolean)
			.join(" - ");
		if (!hasMemberFields) return teamLine;
		const memberLines = membersOf(team).map((member) => {
			const memberLine = memberFields
				.map((field) => memberFieldValue(member, field, memberDiscordIds))
				.filter(Boolean)
				.join(" - ");
			return groupByTeam ? `  ${memberLine}` : memberLine;
		});
		return [teamLine, ...memberLines].filter(Boolean).join("\n");
	});

	return entries
		.filter(Boolean)
		.join(groupByTeam && hasMemberFields ? "\n\n" : "\n");
}

function handleDownload({
	content,
	filename,
	format,
}: {
	content: string;
	filename: string;
	format: ExportFormat;
}) {
	if (format === "csv") {
		downloadCsv(filename, content);
		return;
	}
	downloadBlob(
		filename,
		new Blob([content], { type: "text/plain;charset=utf-8" }),
	);
}
