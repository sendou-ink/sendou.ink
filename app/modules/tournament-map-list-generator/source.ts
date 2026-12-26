import { invariant } from "~/utils/invariant";
import { sourceTypes } from "./constants";
import type {
	DBTournamentMaplistSource,
	TournamentMaplistSource,
} from "./types";

export function serializeMaplistSource(
	source: TournamentMaplistSource,
): DBTournamentMaplistSource {
	return typeof source === "number" ? String(source) : source;
}

export function parseMaplistSource(
	source: DBTournamentMaplistSource,
): TournamentMaplistSource {
	if (sourceTypes.includes(source as (typeof sourceTypes)[number])) {
		return source as (typeof sourceTypes)[number];
	}

	const teamId = Number(source);

	invariant(!Number.isNaN(teamId), `Invalid source: ${source}`);

	return teamId;
}
