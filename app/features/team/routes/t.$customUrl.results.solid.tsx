// twin-of: t.$customUrl.results.tsx@35008b2f1079
import { Main } from "~/components/Main";
import { TeamGoBackButton } from "~/features/team/components/TeamGoBackButton";
import { TeamResultsTable } from "~/features/team/components/TeamResultsTable";
import { useLoaderData } from "~/glue/matches";
import type { loader } from "../loaders/t.$customUrl.results.server";

export const handle = {
	i18n: ["user"],
};

export default function TeamResultsPage() {
	const data = useLoaderData<typeof loader>();

	return (
		<Main class="stack lg">
			<TeamGoBackButton />
			<TeamResultsTable results={data.results} />
		</Main>
	);
}
