import { CHAT_QUERY_FUNCTIONS } from "~/features/chat/api/chat-queries";
import * as helpdeskMutations from "~/features/helpdesk/api/helpdesk-mutations";
import { HELPDESK_QUERY_FUNCTIONS } from "~/features/helpdesk/api/helpdesk-queries";
import * as layoutMutations from "~/features/layout/api/layout-mutations";
import * as notificationMutations from "~/features/notifications/api/notification-mutations";
import { SEARCH_FUNCTION } from "~/features/search/api/search-queries";
import { USER_CARD_FRIENDSHIP_FUNCTION } from "~/features/user-card/api/user-card-friendship-queries";
import { USER_CARDS_FUNCTION } from "~/features/user-card/api/user-card-queries";
import { OWN_BAN_FUNCTION } from "../api/suspended-queries";

/** What the helpdesk's pages read: the header's search and the requests' chats with their authors' cards included. */
const HELPDESK_PAGE_QUERIES = [
	...HELPDESK_QUERY_FUNCTIONS,
	...CHAT_QUERY_FUNCTIONS,
	SEARCH_FUNCTION,
	USER_CARDS_FUNCTION,
	USER_CARD_FRIENDSHIP_FUNCTION,
];

/** What a requester does on the helpdesk's pages, the layout's bell and side nav included, not what a handler does. */
const HELPDESK_PAGE_MUTATIONS = [
	helpdeskMutations.createPost,
	helpdeskMutations.cancelPost,
	helpdeskMutations.addPostImages,
	notificationMutations.markNotificationsSeen,
	layoutMutations.setSideNavCollapsed,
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
			? [OWN_BAN_FUNCTION, ...(isHelpdeskRevoked ? [] : HELPDESK_PAGE_QUERIES)]
			: isHelpdeskRevoked
				? []
				: HELPDESK_PAGE_MUTATIONS;

	return functions
		.map((fn) => (fn as unknown as { id?: string }).id)
		.filter((id) => id !== undefined);
}
