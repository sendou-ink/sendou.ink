import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, test } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-react";
import * as MusicPlayback from "~/features/broadcast/core/MusicPlayback";
import { MusicControls } from "./MusicDashboard";

const TRACK = {
	id: "0".repeat(32),
	durationMs: 60_000,
	title: "Splattack!",
	artist: null,
};

describe("MusicControls", () => {
	test("has a volume for the casters muted and one for them unmuted", async () => {
		await renderControls({ hasCasters: true, volumeUnderCasters: 20 });

		await expect
			.element(page.getByLabelText("Casters muted"))
			.toHaveValue("80");
		await expect
			.element(page.getByLabelText("Casters unmuted"))
			.toHaveValue("20");
	});

	test("has one volume without casters", async () => {
		await renderControls({ hasCasters: false, volumeUnderCasters: 20 });

		await expect.element(page.getByLabelText("Volume")).toHaveValue("80");
		await expect
			.element(page.getByTestId("broadcast-music-volume-under-casters"))
			.not.toBeInTheDocument();
	});

	test("has the same volume under the casters for music started before it had one", async () => {
		await renderControls({ hasCasters: true, volumeUnderCasters: undefined });

		await expect
			.element(page.getByLabelText("Casters unmuted"))
			.toHaveValue("80");
	});
});

function renderControls({
	hasCasters,
	volumeUnderCasters,
}: {
	hasCasters: boolean;
	volumeUnderCasters: number | undefined;
}) {
	const tracks = [TRACK];
	const router = createMemoryRouter([
		{
			path: "*",
			element: (
				<MusicControls
					music={{
						...MusicPlayback.start({ tracks, volume: 80, now: 0 }),
						volumeUnderCasters,
					}}
					library={{
						tracks,
						files: [],
						add: async () => ({ tracks, problems: [] }),
						update: async () => tracks,
						move: async () => tracks,
						remove: async () => tracks,
					}}
					hasCasters={hasCasters}
					now={0}
					onShowLibrary={() => {}}
				/>
			),
		},
	]);

	return render(<RouterProvider router={router} />);
}
