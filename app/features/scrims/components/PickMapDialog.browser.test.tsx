import { describe, expect, test, vi } from "vitest";
import { SendouButton } from "~/components/elements/Button";
import { render } from "~/utils/test-render";
import { PickMapDialog } from "./PickMapDialog";

vi.mock("../api/scrim-match-mutations", () => ({ pickMap: vi.fn() }));

describe("PickMapDialog", () => {
	test("closes without picking a map", async () => {
		const screen = await render(() => (
			<PickMapDialog
				scrimPostId={1}
				mapId={1}
				heading="Pick the map"
				trigger={<SendouButton>Pick</SendouButton>}
			/>
		));

		await screen.getByRole("button", { name: "Pick" }).click();
		const dialog = screen.getByRole("dialog", { name: "Pick the map" });
		await expect.element(dialog).toBeVisible();

		await screen.getByRole("button", { name: "Close" }).click();

		await expect.element(dialog).not.toBeInTheDocument();
	});
});
