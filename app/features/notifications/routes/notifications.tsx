import { defineFileRoute } from "@solidjs/router/fs";
import { createMemo } from "solid-js";
import { Bell } from "~/components/icons/lucide";
import { Main } from "~/components/Main";
import { useMetaTags } from "~/hooks/useMetaTags";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { SETTINGS_PAGE } from "~/utils/urls";
import * as queries from "../api/notification-queries";
import { NotificationsList } from "../components/NotificationList";
import {
	useMarkNotificationsAsSeen,
	useStickyUnseenIds,
} from "../notifications-hooks";
import styles from "./notifications.module.css";

export const route = defineFileRoute("/notifications", {
	preload: () => void queries.notifications(),
});

export default function NotificationsPage() {
	const { t } = useTranslation(["common"]);
	const notifications = createMemo(() => queries.notifications());
	const unseenIds = useStickyUnseenIds(notifications, () => true);

	useMetaTags(() => ({ title: "Notifications" }));

	useMarkNotificationsAsSeen(() => Array.from(unseenIds()));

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
			{notifications().length === 0 ? (
				<div>{t("common:notifications.empty")}</div>
			) : (
				<NotificationsList
					notifications={notifications()}
					unseenIds={unseenIds()}
				/>
			)}
			<div class="text-xs text-lighter mt-6">
				{t("common:notifications.fullList.explanation")}
			</div>
		</Main>
	);
}
