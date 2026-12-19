import type { RouteProps } from "@solidjs/router";
import { createMemo } from "solid-js";
import { Main } from "~/components/Main";
import { TeamGoBackButton } from "~/features/team/components/TeamGoBackButton";
import { TeamResultsTable } from "~/features/team/components/TeamResultsTable";
import * as queries from "../api/team-queries";

export const handle = {
	i18n: ["user"],
};

export default function TeamResultsPage(
	props: RouteProps<"/t/:customUrl/results">,
) {
	const data = createMemo(() => queries.teamResults(props.params.customUrl));

	return (
		<Main class="stack lg">
			<TeamGoBackButton />
			<TeamResultsTable results={data().results} />
		</Main>
	);
}
