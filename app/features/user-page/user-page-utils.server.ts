import { notFound, notFoundIfNullish } from "~/utils/remix.server";
import * as UserRepository from "./UserRepository.server";

/** The user of a user page, by the `identifier` of its URL (their id or custom URL), a 404 when there is none. */
export async function pageUserOf(identifier: string) {
	if (typeof identifier !== "string") notFound();

	return notFoundIfNullish(
		await UserRepository.findPageUserByIdentifier(identifier),
	);
}

/** Id of the user of a user page, by the `identifier` of its URL, a 404 when there is none. */
export async function pageUserId(identifier: string) {
	return (await pageUserOf(identifier)).id;
}
