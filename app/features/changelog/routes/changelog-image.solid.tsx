// twin-of: changelog-image.tsx@e62bb36f0826
import { Main } from "~/components/Main";
import { useLoaderData } from "~/glue/matches";
import { ChangelogGraphic } from "../components/ChangelogGraphic";
import type { loader } from "../loaders/changelog-image.server";

// this page is not accessible in production, its canvas is screenshotted by
// scripts/generate-changelog-image.ts

export default function ChangelogImagePage() {
	const data = useLoaderData<typeof loader>();

	return (
		<Main class="stack lg">
			<div class="stack sm">
				<h1>Changelog Image</h1>
				<div class="text-sm text-lighter">
					{data.entries.length} entries. Add <code>?since=&lt;sha&gt;</code> to
					only show the entries added after that commit.
				</div>
			</div>
			<div
				data-changelog-entries={JSON.stringify(data.entries)}
				data-changelog-head={data.headSha}
			>
				<ChangelogGraphic date={new Date()} entries={data.entries} />
			</div>
		</Main>
	);
}
