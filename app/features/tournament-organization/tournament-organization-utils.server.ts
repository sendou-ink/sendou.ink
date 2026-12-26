import * as v from "valibot";
import { badRequest, notFoundIfNullish } from "~/utils/http-errors.server";
import * as TournamentOrganizationRepository from "./TournamentOrganizationRepository.server";

/** The organization with the `slug`, 404 if there is none or it is archived (unless `allowArchived`). */
export async function organizationBySlug(
	slug: string,
	{ allowArchived = false }: { allowArchived?: boolean } = {},
) {
	if (!v.is(v.string(), slug)) badRequest();

	const organization = await TournamentOrganizationRepository.findBySlug(slug);

	return notFoundIfNullish(
		organization && (allowArchived || !organization.isArchived)
			? organization
			: null,
	);
}
