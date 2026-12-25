import { defineFileRoute } from "@solidjs/router/fs";
import { Main } from "~/components/Main";
import { createLiveData, useLiveQueries } from "~/features/chat/chat-hooks";
import { useMetaTags } from "~/hooks/useMetaTags";
import type { SendouRouteHandle } from "~/utils/remix.server";
import { HELPDESK_PAGE } from "~/utils/urls";
import { createPost } from "../api/helpdesk-mutations";
import * as queries from "../api/helpdesk-queries";
import type { HelpdeskPickerEntry } from "../components/HelpdeskCategoryIcon";
import { HelpdeskNewPost } from "../components/HelpdeskNewPost";
import { SITE_HELPDESK_CATEGORIES } from "../helpdesk-constants";
import { helpdeskNewPage } from "../helpdesk-urls";

export const route = defineFileRoute("/helpdesk/new", {
	preload: () => void queries.helpdeskNewPost(),
});

export const handle: SendouRouteHandle = {
	i18n: ["helpdesk", "user"],
};

const NOT_BANNED_CATEGORIES = SITE_HELPDESK_CATEGORIES.filter(
	(category) => category !== "BAN_APPEAL",
);

const SITE_PICKER_ENTRIES: HelpdeskPickerEntry[] = [
	NOT_BANNED_CATEGORIES[0],
	"REPORT_USER",
	...NOT_BANNED_CATEGORIES.slice(1),
];

// a suspended user can't file user reports
const BANNED_PICKER_ENTRIES: HelpdeskPickerEntry[] = [
	...SITE_HELPDESK_CATEGORIES,
];

export default function HelpdeskNewPage() {
	useMetaTags(() => ({ title: "New helpdesk request" }));
	const newPost = createLiveData(queries.helpdeskNewPost);
	useLiveQueries([queries.helpdeskNewPost.key]);

	return (
		<Main>
			<HelpdeskNewPost
				mutation={createPost}
				// the site helpdesk has no note to read first, tournaments write their own
				note={null}
				blockReason={newPost().blockReason}
				entries={
					newPost().isBanned ? BANNED_PICKER_ENTRIES : SITE_PICKER_ENTRIES
				}
				newPage={helpdeskNewPage}
				listPage={HELPDESK_PAGE}
				showsSupporterPriority
			/>
		</Main>
	);
}
