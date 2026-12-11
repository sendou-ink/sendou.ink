import type { LoaderFunctionArgs } from "react-router";
import { getUser } from "~/features/auth/core/user.server";
import type { BracketDerivedMeta } from "~/features/tournament-bracket/core/Tournament";
import {
	bracketsMetaCached,
	requireTournamentVisible,
	tournamentDataCached,
} from "~/features/tournament-bracket/core/Tournament.server";
import { parseParams } from "~/utils/remix.server";
import { idObject } from "~/utils/schema";

export type TournamentLayoutLoaderData = {
	bracketsMeta: BracketDerivedMeta[];
};

/** State of the brackets, loaded apart from the rest of the tournament (`to.$id`) as every set ending changes it. */
export const loader = async ({
	params,
}: LoaderFunctionArgs): Promise<TournamentLayoutLoaderData> => {
	const { id: tournamentId } = parseParams({ params, schema: idObject });

	const tournament = await tournamentDataCached(tournamentId);
	requireTournamentVisible({ ctx: tournament.ctx, user: getUser() });

	return { bracketsMeta: await bracketsMetaCached(tournamentId) };
};
