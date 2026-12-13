import { useTranslation } from "react-i18next";
import { type MetaFunction, useLoaderData } from "react-router";
import { EmptyState } from "~/components/EmptyState";
import { Main } from "~/components/Main";
import { PageHeader } from "~/components/PageHeader";
import { metaTags } from "~/utils/remix";
import type { SendouRouteHandle } from "~/utils/remix.server";
import { HelpdeskPostList } from "../components/HelpdeskPostList";
import { loader } from "../loaders/helpdesk.server";

export { loader };

export const meta: MetaFunction = (args) => {
	return metaTags({ title: "Helpdesk", location: args.location });
};

export const handle: SendouRouteHandle = {
	i18n: ["helpdesk"],
};

export default function HelpdeskPage() {
	const { t } = useTranslation(["helpdesk"]);
	const data = useLoaderData<typeof loader>();

	return (
		<Main className="stack lg">
			<PageHeader title={t("helpdesk:title")} />
			{data.posts.length === 0 ? (
				<EmptyState>{t("helpdesk:list.empty")}</EmptyState>
			) : null}
			<HelpdeskPostList posts={data.posts} />
		</Main>
	);
}
