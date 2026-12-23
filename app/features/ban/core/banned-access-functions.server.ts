import * as helpdeskMutations from "~/features/helpdesk/api/helpdesk-mutations";
import { HELPDESK_QUERY_FUNCTIONS } from "~/features/helpdesk/api/helpdesk-queries";
import { OWN_BAN_FUNCTION } from "../api/suspended-queries";

/** What a requester does to their own requests, not what a handler does. */
const HELPDESK_MUTATIONS = [
	helpdeskMutations.createPost,
	helpdeskMutations.cancelPost,
	helpdeskMutations.addPostImages,
];

/** The ids of the server functions a banned user may call, see `BannedAccess` for the paths open to them. */
export function bannedAccessFunctionIds({
	type,
	isHelpdeskRevoked,
}: {
	type: "QUERY" | "MUTATION";
	isHelpdeskRevoked: boolean;
}) {
	const functions =
		type === "QUERY"
			? [
					OWN_BAN_FUNCTION,
					...(isHelpdeskRevoked ? [] : HELPDESK_QUERY_FUNCTIONS),
				]
			: isHelpdeskRevoked
				? []
				: HELPDESK_MUTATIONS;

	return functions
		.map((fn) => (fn as unknown as { id?: string }).id)
		.filter((id) => id !== undefined);
}
