import { defineFileRoute } from "@solidjs/router/fs";
import { EmptyState } from "~/components/EmptyState";
import { Main } from "~/components/Main";
import { PageHeader } from "~/components/PageHeader";
import { createLiveData, useLiveQueries } from "~/features/chat/chat-hooks";
import { useMetaTags } from "~/hooks/useMetaTags";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { SendouRouteHandle } from "~/utils/remix.server";
import * as queries from "../api/helpdesk-queries";
import { HelpdeskPostList } from "../components/HelpdeskPostList";

export const route = defineFileRoute("/helpdesk", {
	preload: () => void queries.helpdeskPosts(),
});

export const handle: SendouRouteHandle = {
	i18n: ["helpdesk"],
};

export default function HelpdeskPage() {
	useMetaTags(() => ({ title: "Helpdesk" }));
	const { t } = useTranslation(["helpdesk"]);
	const posts = createLiveData(queries.helpdeskPosts);
	useLiveQueries([queries.helpdeskPosts.key]);

	return (
		<Main class="stack lg">
			<PageHeader title={t("helpdesk:title")} />
			{posts().length === 0 ? (
				<EmptyState>{t("helpdesk:list.empty")}</EmptyState>
			) : null}
			<HelpdeskPostList posts={posts()} />
		</Main>
	);
}
