import { Plus } from "lucide-react";
import { useTranslation } from "react-i18next";
import { type MetaFunction, useLoaderData } from "react-router";
import { EmptyState } from "~/components/EmptyState";
import { LinkButton } from "~/components/elements/Button";
import { Main } from "~/components/Main";
import { PageHeader } from "~/components/PageHeader";
import { metaTags } from "~/utils/remix";
import type { SendouRouteHandle } from "~/utils/remix.server";
import { HelpdeskPostList } from "../components/HelpdeskPostList";
import { helpdeskNewPage } from "../helpdesk-urls";
import { loader } from "../loaders/helpdesk.server";
import styles from "./helpdesk.module.css";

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
		<Main halfWidth className="stack lg">
			<div className={styles.header}>
				<PageHeader title={t("helpdesk:title")} />
				<LinkButton to={helpdeskNewPage()} icon={<Plus />} size="small">
					{t("helpdesk:newRequest")}
				</LinkButton>
			</div>
			{data.posts.length === 0 ? (
				// XXX: pass the helpdesk nav icon once the nav link step adds one
				<EmptyState>{t("helpdesk:list.empty")}</EmptyState>
			) : null}
			<HelpdeskPostList posts={data.posts} />
		</Main>
	);
}
