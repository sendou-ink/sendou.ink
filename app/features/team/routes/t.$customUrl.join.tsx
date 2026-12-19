import type { RouteProps } from "@solidjs/router";
import { createMemo } from "solid-js";
import { SendouButton } from "~/components/elements/Button";
import { Main } from "~/components/Main";
import { useMutation } from "~/hooks/useMutation";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { useLocationSearchParams } from "~/modules/search-params/hooks";
import type { SendouRouteHandle } from "~/utils/remix.server";
import * as mutations from "../api/team-mutations";
import * as queries from "../api/team-queries";
import { teamJoinSearchParams } from "../team-search-params";
import styles from "./t.$customUrl.join.module.css";

export const handle: SendouRouteHandle = {
	i18n: ["team"],
};

export default function JoinTeamPage(props: RouteProps<"/t/:customUrl/join">) {
	const { t } = useTranslation(["team", "common"]);
	const searchParams = useLocationSearchParams(teamJoinSearchParams);
	const data = createMemo(() =>
		queries.teamJoin(props.params.customUrl, searchParams().code),
	);
	const joinTeam = useMutation(mutations.joinTeam);

	return (
		<Main>
			<div class={styles.inviteContainer}>
				<div class="text-center">
					{t(`team:validation.${data().validation}`, {
						teamName: data().teamName,
					})}
				</div>
				{data().validation === "VALID" ? (
					<SendouButton
						size="big"
						onClick={() =>
							void joinTeam({
								customUrl: props.params.customUrl,
								inviteCode: searchParams().code ?? "",
							})
						}
						isPending={joinTeam.pending()}
						testId="join-team-button"
					>
						{t("common:actions.join")}
					</SendouButton>
				) : null}
			</div>
		</Main>
	);
}
