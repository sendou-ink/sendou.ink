import { expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { render } from "~/utils/test-render";
import { setScene } from "../api/broadcast-cast-mutations";
import { CastChannelWrapper } from "../tests/CastChannelWrapper";
import { ScenePicker } from "./ScenePicker";
import { SetSceneButton } from "./SetSceneButton";

vi.mock("../api/broadcast-cast-mutations", () => ({ setScene: vi.fn() }));

test("a picked scene's tile is pending with its icon and hotkey until it is saved", async () => {
	const { promise: saved, resolve: finishSaving } =
		Promise.withResolvers<never>();
	vi.mocked(setScene).mockReturnValue(saved);
	await render(
		() => (
			<ScenePicker
				selected="break"
				renderTile={(scene, tileProps) => (
					<SetSceneButton
						itemId={2}
						scene={scene}
						class={tileProps.class}
						isDisabled={tileProps.isDisabled}
					>
						{tileProps.children}
					</SetSceneButton>
				)}
			/>
		),
		{ wrapper: CastChannelWrapper },
	);
	const tile = page.getByTestId("broadcast-scene-casters");
	const otherTile = page.getByTestId("broadcast-scene-bracket");

	await tile.click();

	await expect.element(tile).toHaveAttribute("aria-busy", "true");
	expect(tile.element().querySelector("svg")).not.toBeNull();
	expect(tile.element().querySelector("kbd")).not.toBeNull();
	await expect.element(otherTile).not.toHaveAttribute("aria-busy");

	finishSaving(undefined as never);

	await expect.element(tile).not.toHaveAttribute("aria-busy");
	expect(tile.element().querySelector("svg")).not.toBeNull();
});
