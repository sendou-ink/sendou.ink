import { defineFileRoute } from "@solidjs/router/fs";
import { createMemo, Loading, lazy } from "solid-js";
import { BackLink } from "~/components/BackLink";
import { EmptyState } from "~/components/EmptyState";
import { Main } from "~/components/Main";
import { PageHeader } from "~/components/PageHeader";
import { useHydrated } from "~/hooks/useHydrated";
import { useMetaTags } from "~/hooks/useMetaTags";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { ogPageImage } from "~/utils/meta-tags";
import type { SendouRouteHandle } from "~/utils/route-handle";
import { CALENDAR_PAGE, LAN_MAP_PAGE, navIconUrl } from "~/utils/urls";
import * as queries from "../api/calendar-queries";
import styles from "./calendar_.lan-map.module.css";

export const route = defineFileRoute("/calendar/lan-map", {
	preload: () => {
		void queries.lanMap();
	},
});

export const handle: SendouRouteHandle = {
	i18n: ["calendar"],
	breadcrumb: () => [
		{
			imgPath: navIconUrl("calendar"),
			href: CALENDAR_PAGE,
			type: "IMAGE",
		},
		{
			text: "LAN map",
			href: LAN_MAP_PAGE,
			type: "TEXT",
		},
	],
};

const LanMap = lazy(() => import("../components/LanMap"), {
	export: "LanMap",
});

export default function LanMapPage() {
	const { t } = useTranslation(["calendar"]);
	const data = createMemo(() => queries.lanMap());
	const isHydrated = useHydrated();

	useMetaTags(() => ({
		title: "LAN map",
		ogTitle: "Splatoon LAN events near you",
		image: ogPageImage("calendar"),
		description:
			"Map of upcoming in-person Splatoon tournaments and events around the world.",
	}));

	return (
		<Main bigger class="stack md">
			<PageHeader
				title={t("calendar:lanMap.title")}
				back={<BackLink to={CALENDAR_PAGE} />}
			/>
			{data().lans.length === 0 ? (
				<EmptyState navItem="calendar">
					{t("calendar:lanMap.noLans")}
				</EmptyState>
			) : isHydrated() ? (
				<Loading fallback={<div class={styles.placeholder} />}>
					<LanMap lans={data().lans} />
				</Loading>
			) : (
				<div class={styles.placeholder} />
			)}
		</Main>
	);
}
