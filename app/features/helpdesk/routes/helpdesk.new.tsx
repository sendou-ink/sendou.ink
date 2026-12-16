import { Main } from "~/components/Main";
import { useLoaderData } from "~/glue/matches";
import type { MetaFunction } from "~/utils/http";
import { metaTags } from "~/utils/remix";
import type { SendouRouteHandle } from "~/utils/remix.server";
import { HELPDESK_PAGE } from "~/utils/urls";
import type { HelpdeskPickerEntry } from "../components/HelpdeskCategoryIcon";
import { HelpdeskNewPost } from "../components/HelpdeskNewPost";
import { SITE_HELPDESK_CATEGORIES } from "../helpdesk-constants";
import { helpdeskNewPage } from "../helpdesk-urls";
import type { loader } from "../loaders/helpdesk.new.server";

export const meta: MetaFunction = (args) => {
	return metaTags({ title: "New helpdesk request", location: args.location });
};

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
	const data = useLoaderData<typeof loader>();

	return (
		<Main>
			<HelpdeskNewPost
				// the site helpdesk has no note to read first, tournaments write their own
				note={null}
				blockReason={data.blockReason}
				entries={data.isBanned ? BANNED_PICKER_ENTRIES : SITE_PICKER_ENTRIES}
				newPage={helpdeskNewPage}
				listPage={HELPDESK_PAGE}
				showsSupporterPriority
			/>
		</Main>
	);
}
