import { useTranslation } from "react-i18next";
import { type MetaFunction, useLoaderData } from "react-router";
import { BackLink } from "~/components/BackLink";
import { Main } from "~/components/Main";
import { PageHeader } from "~/components/PageHeader";
import { useHasPermission } from "~/modules/permissions/hooks";
import { metaTags } from "~/utils/remix";
import type { SendouRouteHandle } from "~/utils/remix.server";
import { ADMIN_PAGE, HELPDESK_PAGE } from "~/utils/urls";
import { action } from "../actions/helpdesk.$id.server";
import { HelpdeskPostDetail } from "../components/HelpdeskPostDetail";
import { loader } from "../loaders/helpdesk.$id.server";

export { action, loader };

export const meta: MetaFunction = (args) => {
	return metaTags({ title: "Helpdesk request", location: args.location });
};

export const handle: SendouRouteHandle = {
	i18n: ["helpdesk"],
};

export default function HelpdeskPostPage() {
	const { t } = useTranslation(["helpdesk"]);
	const data = useLoaderData<typeof loader>();
	const isSiteHandler =
		useHasPermission(data.post, "HANDLE") && data.post.tournamentId === null;

	return (
		<Main halfWidth className="stack lg">
			<PageHeader
				title={t("helpdesk:title")}
				back={<BackLink to={isSiteHandler ? ADMIN_PAGE : HELPDESK_PAGE} />}
			/>
			<HelpdeskPostDetail detail={data} />
		</Main>
	);
}
