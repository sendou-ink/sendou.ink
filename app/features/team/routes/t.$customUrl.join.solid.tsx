// twin-of: t.$customUrl.join.tsx@76c8ff4214a0
import { useLocation } from "@solidjs/router";
import { Main } from "~/components/Main";
import { SubmitButton } from "~/components/SubmitButton";
import { useFetcher } from "~/glue/fetcher";
import { useLoaderData } from "~/glue/matches";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { SendouRouteHandle } from "~/utils/remix.server";
import styles from "./t.$customUrl.join.module.css";

export const handle: SendouRouteHandle = {
	i18n: ["team"],
};

export default function JoinTeamPage() {
	const { t } = useTranslation(["team", "common"]);
	const data = useLoaderData<{
		// not sure why using typeof loader here results validation in being typed as "string"
		validation:
			| "SHORT_CODE"
			| "INVITE_CODE_WRONG"
			| "TEAM_FULL"
			| "REACHED_TEAM_COUNT_LIMIT"
			| "VALID";
		teamName: string;
	}>();
	const location = useLocation();
	const fetcher = useFetcher();

	return (
		<Main>
			<form
				method="post"
				action={`${location.pathname}${location.search}`}
				class={styles.inviteContainer}
				onSubmit={(event) => {
					event.preventDefault();
					void fetcher.submit(event.currentTarget, {
						method: "post",
						action: `${location.pathname}${location.search}`,
					});
				}}
			>
				<div class="text-center">
					{t(`team:validation.${data.validation}`, {
						teamName: data.teamName,
					})}
				</div>
				{data.validation === "VALID" ? (
					<SubmitButton size="big" state={fetcher.state()}>
						{t("common:actions.join")}
					</SubmitButton>
				) : null}
			</form>
		</Main>
	);
}
