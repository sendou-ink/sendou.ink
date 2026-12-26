import { defineFileRoute } from "@solidjs/router/fs";
import { createMemo, Show } from "solid-js";
import { Alert } from "~/components/Alert";
import { Main } from "~/components/Main";
import { BUILD } from "~/features/builds/builds-constants";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { useLocationSearchParams } from "~/modules/search-params/hooks";
import type { SendouRouteHandle } from "~/utils/route-handle";
import * as queries from "../api/user-build-queries";
import { NewBuildForm } from "../components/NewBuildForm";
import { useUserPageLayoutData } from "../user-page-hooks";
import { userBuildsNewSearchParams } from "../user-page-search-params";

export const route = defineFileRoute("/u/:identifier/builds/new", {
	preload: ({ location }) => {
		void queries.buildForm(
			userBuildsNewSearchParams.parse(new URLSearchParams(location.search)),
		);
	},
});

export const handle: SendouRouteHandle = {
	i18n: ["weapons", "builds", "gear"],
};

export default function NewBuildPage() {
	const params = useLocationSearchParams(userBuildsNewSearchParams);
	const form = createMemo(() => queries.buildForm(params()));
	const layoutData = useUserPageLayoutData();
	const { t } = useTranslation(["builds"]);

	return (
		<Show
			when={layoutData().user.buildsCount < BUILD.MAX_COUNT}
			fallback={
				<Main class="stack items-center">
					<Alert variation="WARNING">{t("builds:reachBuildMaxCount")}</Alert>
				</Main>
			}
		>
			<NewBuildForm
				defaultValues={form().defaultValues}
				gearIdToAbilities={form().gearIdToAbilities}
				isEditing={form().defaultValues?.buildToEditId !== undefined}
			/>
		</Show>
	);
}
