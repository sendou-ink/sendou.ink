import { type MetaFunction, useLoaderData } from "react-router";
import { Main } from "~/components/Main";
import { metaTags } from "~/utils/remix";
import type { SendouRouteHandle } from "~/utils/remix.server";
import { HELPDESK_PAGE } from "~/utils/urls";
import { action } from "../actions/helpdesk.new.server";
import type { HelpdeskPickerEntry } from "../components/HelpdeskCategoryIcon";
import { HelpdeskNewPost } from "../components/HelpdeskNewPost";
import { SITE_HELPDESK_CATEGORIES } from "../helpdesk-constants";
import { helpdeskNewSearchParams } from "../helpdesk-search-params";
import { helpdeskNewPage } from "../helpdesk-urls";
import { loader } from "../loaders/helpdesk.new.server";

export { action, loader };

export const meta: MetaFunction = (args) => {
	return metaTags({ title: "New helpdesk request", location: args.location });
};

export const handle: SendouRouteHandle = {
	i18n: ["helpdesk", "user"],
};

export const shouldRevalidate = helpdeskNewSearchParams.shouldRevalidate;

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
