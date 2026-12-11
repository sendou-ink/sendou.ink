// twin-of: u.$identifier.builds.new.tsx@54bc79605d5b
import { Show } from "solid-js";
import { Alert } from "~/components/Alert";
import { Main } from "~/components/Main";
import { BUILD } from "~/features/builds/builds-constants";
import { useLoaderData } from "~/glue/matches";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { SendouRouteHandle } from "~/utils/remix.server";
import { NewBuildForm } from "../components/NewBuildForm";
import type { loader } from "../loaders/u.$identifier.builds.new.server";
import { useUserPageLayoutData } from "../user-page-hooks";

export const handle: SendouRouteHandle = {
	i18n: ["weapons", "builds", "gear"],
};

export default function NewBuildPage() {
	const data = useLoaderData<typeof loader>();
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
				defaultValues={data.defaultValues}
				gearIdToAbilities={data.gearIdToAbilities}
				isEditing={data.defaultValues?.buildToEditId !== undefined}
			/>
		</Show>
	);
}
