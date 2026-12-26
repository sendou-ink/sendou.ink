import type { RouteProps } from "@solidjs/router";
import { defineFileRoute } from "@solidjs/router/fs";
import { BackLink } from "~/components/BackLink";
import { Main } from "~/components/Main";
import { PageHeader } from "~/components/PageHeader";
import { createLiveData, useLiveQueries } from "~/features/chat/chat-hooks";
import { useMetaTags } from "~/hooks/useMetaTags";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { useHasPermission } from "~/modules/permissions/hooks";
import type { SendouRouteHandle } from "~/utils/route-handle";
import { ADMIN_PAGE, HELPDESK_PAGE } from "~/utils/urls";
import * as queries from "../api/helpdesk-queries";
import { HelpdeskPostDetail } from "../components/HelpdeskPostDetail";

export const route = defineFileRoute("/helpdesk/:id", {
	preload: ({ params }) => void queries.helpdeskPostDetails(params.id),
	info: { chatRooms: (params) => queries.helpdeskPostChatRooms(params.id) },
});

export const handle: SendouRouteHandle = {
	i18n: ["helpdesk"],
};

export default function HelpdeskPostPage(props: RouteProps<"/helpdesk/:id">) {
	useMetaTags(() => ({ title: "Helpdesk request" }));
	const { t } = useTranslation(["helpdesk"]);
	const detail = createLiveData(queries.helpdeskPostDetails, () => [
		props.params.id,
	]);
	useLiveQueries([
		queries.helpdeskPostDetails.key,
		queries.helpdeskPostChatRooms.key,
	]);
	const canHandle = useHasPermission(() => detail().post, "HANDLE");

	return (
		<Main class="stack lg">
			<PageHeader
				title={t("helpdesk:title")}
				back={<BackLink to={canHandle() ? ADMIN_PAGE : HELPDESK_PAGE} />}
			/>
			<HelpdeskPostDetail detail={detail()} />
		</Main>
	);
}
