import * as R from "remeda";
import {
	calculateTentativeTier,
	type TournamentTierNumber,
} from "~/features/tournament/core/tiering";
import * as TournamentOrganizationRepository from "../TournamentOrganizationRepository.server";
import * as Series from "./Series";

/** How many of a series' latest tiered tournaments the tentative tier is taken from. */
const TOURNAMENTS_CONSIDERED = 5;

interface SeriesTentativeTier {
	id: number;
	substringMatches: string[];
	tentativeTier: TournamentTierNumber | null;
}

async function loadCache(): Promise<Map<number, SeriesTentativeTier[]>> {
	const seriesByOrganizationId = Map.groupBy(
		await TournamentOrganizationRepository.findAllSeries(),
		(series) => series.organizationId,
	);
	const tournamentsByOrganizationId = Map.groupBy(
		await TournamentOrganizationRepository.findAllTieredTournaments(),
		(tournament) => tournament.organizationId,
	);

	// series without a tier stay listed so their events don't fall back to a less specific series
	const result = new Map<number, SeriesTentativeTier[]>();
	for (const [organizationId, series] of seriesByOrganizationId) {
		const tournamentsBySeriesId = Map.groupBy(
			tournamentsByOrganizationId.get(organizationId) ?? [],
			(tournament) =>
				Series.findByEventName({ series, eventName: tournament.name })?.id,
		);

		result.set(
			organizationId,
			series.map(({ id, substringMatches }) => ({
				id,
				substringMatches,
				tentativeTier: calculateTentativeTier(
					R.takeLast(
						tournamentsBySeriesId.get(id) ?? [],
						TOURNAMENTS_CONSIDERED,
					).map((tournament) => tournament.tier),
				),
			})),
		);
	}
	return result;
}

let cache = await loadCache();

export function getTentativeTier(
	orgId: number,
	tournamentName: string,
): TournamentTierNumber | null {
	const seriesList = cache.get(orgId);
	if (!seriesList) return null;

	const match = Series.findByEventName({
		series: seriesList,
		eventName: tournamentName,
	});

	return match?.tentativeTier ?? null;
}

export function getSeriesTentativeTier({
	organizationId,
	seriesId,
}: {
	organizationId: number;
	seriesId: number;
}): TournamentTierNumber | null {
	const series = cache.get(organizationId)?.find((s) => s.id === seriesId);

	return series?.tentativeTier ?? null;
}

export async function refreshTentativeTiersCache(): Promise<void> {
	cache = await loadCache();
}
