import { defineFileRoute } from "@solidjs/router/fs";
import { createMemo } from "solid-js";
import { Main } from "~/components/Main";
import { useLocationSearchParams } from "~/modules/search-params/hooks";
import * as queries from "../api/changelog-image-queries";
import { changelogSearchParams } from "../changelog-search-params";
import { ChangelogGraphic } from "../components/ChangelogGraphic";

export const route = defineFileRoute("/admin/changelog-image", {
	preload: ({ location }) =>
		void queries.changelogImage(
			changelogSearchParams.parse(new URLSearchParams(location.search)).since,
		),
});

// this page is not accessible in production, its canvas is screenshotted by
// scripts/generate-changelog-image.ts

export default function ChangelogImagePage() {
	const params = useLocationSearchParams(changelogSearchParams);
	const data = createMemo(() => queries.changelogImage(params().since));

	return (
		<Main class="stack lg">
			<div class="stack sm">
				<h1>Changelog Image</h1>
				<div class="text-sm text-lighter">
					{data().entries.length} entries. Add <code>?since=&lt;sha&gt;</code>{" "}
					to only show the entries added after that commit.
				</div>
			</div>
			<div
				data-changelog-entries={JSON.stringify(data().entries)}
				data-changelog-head={data().headSha}
			>
				<ChangelogGraphic
					date={Temporal.Now.plainDateISO()}
					entries={data().entries}
				/>
			</div>
		</Main>
	);
}
