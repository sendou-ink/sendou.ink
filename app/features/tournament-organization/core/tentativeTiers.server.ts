import { calculateTentativeTier } from "~/features/tournament/core/tiering";
import * as TournamentOrganizationRepository from "../TournamentOrganizationRepository.server";
import * as Series from "./Series";

interface SeriesMatch {
	substringMatches: string[];
	tentativeTier: number | null;
}

async function loadCache(): Promise<Map<number, SeriesMatch[]>> {
	const rows = await TournamentOrganizationRepository.findAllSeries();

	// series without a tier stay listed so their events don't fall back to a less specific series
	const result = new Map<number, SeriesMatch[]>();
	for (const row of rows) {
		const tentativeTier = row.tierHistory?.length
			? calculateTentativeTier(row.tierHistory)
			: null;

		const existing = result.get(row.organizationId) ?? [];
		existing.push({
			substringMatches: row.substringMatches,
			tentativeTier,
		});
		result.set(row.organizationId, existing);
	}
	return result;
}

let cache = await loadCache();

export function getTentativeTier(
	orgId: number,
	tournamentName: string,
): number | null {
	const seriesList = cache.get(orgId);
	if (!seriesList) return null;

	const match = Series.findByEventName({
		series: seriesList,
		eventName: tournamentName,
	});

	return match?.tentativeTier ?? null;
}

export async function refreshTentativeTiersCache(): Promise<void> {
	cache = await loadCache();
}
