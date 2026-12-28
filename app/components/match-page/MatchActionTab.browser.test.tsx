import { createSignal } from "solid-js";
import { expect, test } from "vitest";
import { page } from "vitest/browser";
import { SendouTabs } from "~/components/elements/Tabs";
import { render } from "~/utils/test-render";
import { MatchActionTab } from "./MatchActionTab";
import { TAB_KEYS } from "./MatchTabs";

test("a reported map resets the picked winner, KO and the set ending confirmation, not the rest of the tab", async () => {
	const [mapKey, setMapKey] = createSignal(1);

	await render(() => (
		<SendouTabs selectedKey={TAB_KEYS.ACTION}>
			<MatchActionTab
				teams={[
					{ id: 1, name: "Alpha" },
					{ id: 2, name: "Bravo" },
				]}
				mapKey={mapKey()}
				ownTeamId={1}
				stageId={1}
				mode="SZ"
				withKo
				setEnding={{
					teams: { alpha: { name: "Alpha" }, bravo: { name: "Bravo" } },
					score: { alpha: 1, bravo: 0 },
					maps: [],
					currentRosters: { alpha: [], bravo: [] },
					setEndingTeamIds: [1],
				}}
				secondaryAction={<input aria-label="Draft" />}
			/>
		</SendouTabs>
	));
	await page.getByRole("textbox", { name: "Draft" }).fill("unsent");
	await page.getByTestId("winner-radio-1").click();
	await page.getByTestId("ko-checkbox").click();
	await page.getByTestId("report-score-button").click();
	await expect
		.element(page.getByTestId("confirm-set-end-button"))
		.toBeVisible();

	setMapKey(2);

	await expect.element(page.getByTestId("report-score-button")).toBeDisabled();
	await expect.element(page.getByTestId("ko-checkbox")).not.toBeChecked();
	await expect
		.element(page.getByRole("textbox", { name: "Draft" }))
		.toHaveValue("unsent");
});
