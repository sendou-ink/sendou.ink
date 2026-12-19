import { createSignal } from "solid-js";
import { describe, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import type { BroadcastMusicTrack } from "~/features/broadcast/broadcast-types";
import type { ClipSource } from "~/features/broadcast/core/ClipTransfer";
import * as MusicPlayback from "~/features/broadcast/core/MusicPlayback";
import { render } from "~/utils/test-render";
import { CastChannelWrapper } from "../tests/CastChannelWrapper";
import { MusicControls } from "./MusicDashboard";

vi.mock("../api/broadcast-cast-mutations", () => ({
	pauseMusic: vi.fn(),
	playMusic: vi.fn(),
	setMusicShuffle: vi.fn(),
	setMusicTracks: vi.fn(),
	setMusicVolume: vi.fn(),
	setMusicVolumeUnderCasters: vi.fn(),
	skipMusic: vi.fn(),
	stopMusic: vi.fn(),
}));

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
	const [libraryTracks] = createSignal<BroadcastMusicTrack[] | null>(tracks);
	const [libraryFiles] = createSignal<ClipSource[]>([]);

	return render(
		() => (
			<MusicControls
				music={{
					...MusicPlayback.start({ tracks, volume: 80, now: 0 }),
					volumeUnderCasters,
				}}
				library={{
					tracks: libraryTracks,
					files: libraryFiles,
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
		{ wrapper: CastChannelWrapper },
	);
}
