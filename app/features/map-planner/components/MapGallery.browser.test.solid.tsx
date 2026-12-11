// twin-of: MapGallery.browser.test.tsx@46cb1f4cb4f1
import { describe, expect, test } from "vitest";
import { render } from "~/utils/test-render.solid";
import * as PlanMap from "../core/PlanMap";
import { MapGallery } from "./MapGallery";

describe("MapGallery", () => {
	test("draws the maps of the mode picked, each at its own size, a Rainmaker map with its count before and after a checkpoint is broken", async () => {
		const screen = await render(() => <MapGallery />);

		await screen.getByText("RM", { exact: true }).click();

		const picture = screen.getByRole("img", { name: "0-RM", exact: true });
		await expect.element(picture).toBeVisible();
		const bounds = PlanMap.boundsOf("0-RM");
		await expect
			.element(picture)
			.toHaveAttribute("width", String(bounds.width));
		await expect
			.element(screen.getByRole("img", { name: "0-RM broken", exact: true }))
			.toBeVisible();
		expect(screen.getByRole("img", { name: "0-TW" }).elements()).toHaveLength(
			0,
		);
	});
});
