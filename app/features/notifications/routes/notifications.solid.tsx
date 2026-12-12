// twin-of: notifications.tsx@4f273bcb7af2

import { createMemo } from "solid-js";
import { Bell } from "~/components/icons/lucide";
import { Main } from "~/components/Main";
import { useLoaderData } from "~/glue/matches";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { MetaFunction } from "~/utils/http";
import { metaTags } from "../../../utils/remix";
import { SETTINGS_PAGE } from "../../../utils/urls";
import { NotificationsList } from "../components/NotificationList";
import type { loader } from "../loaders/notifications.server";
import {
	useMarkNotificationsAsSeen,
	useStickyUnseenIds,
} from "../notifications-hooks";
import styles from "./notifications.module.css";

export const meta: MetaFunction = (args) => {
	return metaTags({
		title: "Notifications",
		location: args.location,
	});
};

export default function NotificationsPage() {
	const { t } = useTranslation(["common"]);
	const data = useLoaderData<typeof loader>();
	const unseenIds = useStickyUnseenIds(
		() => data.notifications,
		() => true,
	);

	const unSeenIdsArr = createMemo(() => Array.from(unseenIds()));

	useMarkNotificationsAsSeen(unSeenIdsArr);

	return (
		<Main class="stack md">
			<div class="stack horizontal justify-between items-center flex-wrap">
				<h2 class={styles.header}>
					<Bell /> {t("common:notifications.title")}
				</h2>
				<a class="text-xs" href={SETTINGS_PAGE}>
					{t("common:notifications.managePush")}
				</a>
			</div>
			{data.notifications.length === 0 ? (
				<div>{t("common:notifications.empty")}</div>
			) : (
				<NotificationsList
					notifications={data.notifications}
					unseenIds={unseenIds()}
				/>
			)}
			<div class="text-xs text-lighter mt-6">
				{t("common:notifications.fullList.explanation")}
			</div>
		</Main>
	);
}
