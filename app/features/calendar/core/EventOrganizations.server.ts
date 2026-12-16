/**
 * The tournament organizations a user may add calendar events and tournaments for: the ones they administer or
 * organize in, established ones only unless the user may add tournaments without one.
 */

import * as R from "remeda";
import * as TournamentOrganizationRepository from "~/features/tournament-organization/TournamentOrganizationRepository.server";

/**
 * The organizations the user may add an event for. A tournament adder may add one without an organization too, which
 * is the `"NO_ORG"` option first in the list.
 */
export async function findValid(userId: number, isTournamentAdder: boolean) {
	const orgs = await TournamentOrganizationRepository.findByUserId(userId, {
		roles: ["ADMIN", "ORGANIZER"],
	});

	if (isTournamentAdder) {
		return [
			"NO_ORG",
			...orgs.map((org) =>
				R.omit(org, ["isEstablished", "role", "roleDisplayName"]),
			),
		];
	}

	return orgs
		.filter((org) => org.isEstablished)
		.map((org) => R.omit(org, ["isEstablished", "role", "roleDisplayName"]));
}
