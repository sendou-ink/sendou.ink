import * as R from "remeda";
import type { LoaderFunctionArgs } from "~/utils/http";
import { notFoundIfNullish, parseParams } from "~/utils/remix.server";
import { idObject } from "~/utils/schema";
import * as XRankPlacementRepository from "../XRankPlacementRepository.server";

export const loader = async (args: LoaderFunctionArgs) => {
	const params = parseParams({
		params: args.params,
		schema: idObject,
	});

	const placements = notFoundIfNullish(
		await XRankPlacementRepository.findPlacementsByPlayerId(params.id),
	);

	const primaryName = placements[0].name;
	const aliases = R.unique(
		placements
			.map((placement) => placement.name)
			.filter((name) => name !== primaryName),
	);

	return {
		placements,
		names: {
			primary: primaryName,
			aliases,
		},
	};
};
