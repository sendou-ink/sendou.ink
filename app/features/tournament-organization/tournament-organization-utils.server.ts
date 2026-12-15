import type { LoaderFunctionArgs } from "react-router";
import * as v from "valibot";
import { notFoundIfNullish, parseParams } from "~/utils/remix.server";
import * as TournamentOrganizationRepository from "./TournamentOrganizationRepository.server";

const organizationParamsSchema = v.object({
	slug: v.string(),
});

/** The organization of the route's `slug` param, 404 if there is none or it is archived (unless `allowArchived`). */
export async function organizationFromParams(
	params: LoaderFunctionArgs["params"],
	{ allowArchived = false }: { allowArchived?: boolean } = {},
) {
	const { slug } = parseParams({ params, schema: organizationParamsSchema });
	const organization = await TournamentOrganizationRepository.findBySlug(slug);

	return notFoundIfNullish(
		organization && (allowArchived || !organization.isArchived)
			? organization
			: null,
	);
}
