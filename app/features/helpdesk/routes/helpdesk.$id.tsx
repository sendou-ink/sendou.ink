import { BackLink } from "~/components/BackLink";
import { Main } from "~/components/Main";
import { PageHeader } from "~/components/PageHeader";
import { useLoaderData } from "~/glue/matches";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { useHasPermission } from "~/modules/permissions/hooks";
import type { MetaFunction } from "~/utils/http";
import { metaTags } from "~/utils/remix";
import type { SendouRouteHandle } from "~/utils/remix.server";
import { ADMIN_PAGE, HELPDESK_PAGE } from "~/utils/urls";
import { HelpdeskPostDetail } from "../components/HelpdeskPostDetail";
import type { loader } from "../loaders/helpdesk.$id.server";

export const meta: MetaFunction = (args) => {
	return metaTags({ title: "Helpdesk request", location: args.location });
};

export const handle: SendouRouteHandle = {
	i18n: ["helpdesk"],
};

export default function HelpdeskPostPage() {
	const { t } = useTranslation(["helpdesk"]);
	const data = useLoaderData<typeof loader>();
	const canHandle = useHasPermission(() => data.post, "HANDLE");
	const isSiteHandler = () => canHandle() && data.post.tournamentId === null;

	return (
		<Main class="stack lg">
			<PageHeader
				title={t("helpdesk:title")}
				back={<BackLink to={isSiteHandler() ? ADMIN_PAGE : HELPDESK_PAGE} />}
			/>
			<HelpdeskPostDetail detail={data} />
		</Main>
	);
}
