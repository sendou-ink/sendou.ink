import { describe, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import * as AudioFeeds from "~/features/broadcast/core/AudioFeeds";
import { render } from "~/utils/test-render";
import { setCasterVolume } from "../api/broadcast-cast-mutations";
import type { BroadcastCaster } from "../broadcast-cast-types";
import { CastChannelWrapper } from "../tests/CastChannelWrapper";
import { CasterFeedsHealth, CasterMixer } from "./CasterMixer";

vi.mock("../api/broadcast-cast-mutations", () => ({
	setCasterVolume: vi.fn(),
	setCastersMuted: vi.fn(),
}));

const CASTERS: BroadcastCaster[] = [
	caster({ userId: 1, name: "Alpha" }),
	caster({ userId: 2, name: "Bravo" }),
	caster({ userId: 3, name: "Charlie", vdoNinjaUrl: null }),
];

describe("CasterMixer", () => {
	test("shows a fader for each caster with a VDO.ninja link", async () => {
		await renderMixer(AudioFeeds.createStore());

		await expect
			.element(page.getByTestId("broadcast-caster-volume-1"))
			.toHaveValue("80");
		await expect
			.element(page.getByTestId("broadcast-caster-volume-2"))
			.toBeInTheDocument();
		await expect
			.element(page.getByTestId("broadcast-caster-strip-3"))
			.not.toBeInTheDocument();
	});

	test("shows what OBS hears of each caster", async () => {
		const feedStore = AudioFeeds.createStore();
		feedStore.report("obs", [
			{ id: 1, isConnected: true, loudness: 25 },
			{ id: 2, isConnected: false, loudness: 0 },
		]);

		await renderMixer(feedStore);

		await expect
			.element(page.getByTestId("broadcast-caster-strip-1"))
			.toHaveAttribute("data-status", "connected");
		await expect
			.element(page.getByTestId("broadcast-caster-strip-2"))
			.toHaveAttribute("data-status", "disconnected");
	});

	test("meters the caster at their volume", async () => {
		const feedStore = AudioFeeds.createStore();
		feedStore.report("obs", [{ id: 1, isConnected: true, loudness: 50 }]);

		await renderMixer(feedStore);

		await expect.poll(() => meterLevel(1)).toBeCloseTo((50 * 0.8) / 100);
	});

	test("meters muted casters in gray", async () => {
		const feedStore = AudioFeeds.createStore();
		feedStore.report("obs", [{ id: 1, isConnected: true, loudness: 50 }]);

		await renderMixer(feedStore, { areCastersMuted: true });

		await expect
			.element(page.getByTestId("broadcast-mute-casters"))
			.toHaveTextContent("Unmute casters");
		await expect.poll(() => meterLevel(1)).toBeCloseTo((50 * 0.8) / 100);
		const meter = page.getByTestId("broadcast-caster-meter-1").element();
		expect(meter.hasAttribute("data-muted")).toBe(true);
		expect(getComputedStyle(meter.firstElementChild!).backgroundImage).toBe(
			"none",
		);
		await expect
			.element(page.getByTestId("broadcast-caster-volume-1"))
			.toHaveValue("80");
	});

	test("shows the volume a fader is moved to while it is being saved", async () => {
		vi.mocked(setCasterVolume).mockReturnValue(new Promise(() => {}));
		await renderMixer(AudioFeeds.createStore());
		const fader = page.getByTestId("broadcast-caster-volume-1");
		const strip = page.getByTestId("broadcast-caster-strip-1");

		await fader.fill("60");
		await expect.element(strip).toHaveTextContent("60%");

		await fader.fill("40");
		await expect.element(strip).toHaveTextContent("40%");
		expect(setCasterVolume).toHaveBeenCalled();
	});

	test("tells no OBS hears the casters while none reports them", async () => {
		await renderMixer(AudioFeeds.createStore());

		await expect
			.element(page.getByTestId("broadcast-caster-strip-1"))
			.toHaveAttribute("data-status", "unknown");
	});
});

describe("CasterFeedsHealth", () => {
	test("warns of a caster whose stream is down", async () => {
		const feedStore = AudioFeeds.createStore();
		feedStore.report("obs", [
			{ id: 1, isConnected: true, loudness: 0 },
			{ id: 2, isConnected: false, loudness: 0 },
		]);

		await render(
			() => (
				<CasterFeedsHealth
					casters={CASTERS}
					feedStore={feedStore}
					onClick={() => {}}
				/>
			),
			{ wrapper: CastChannelWrapper },
		);

		await expect
			.element(page.getByTestId("broadcast-casters-disconnected"))
			.toHaveTextContent("Bravo");
	});

	test("warns of nothing once the caster is connected again", async () => {
		const feedStore = AudioFeeds.createStore();
		feedStore.report("obs", [{ id: 2, isConnected: false, loudness: 0 }]);
		await render(
			() => (
				<CasterFeedsHealth
					casters={CASTERS}
					feedStore={feedStore}
					onClick={() => {}}
				/>
			),
			{ wrapper: CastChannelWrapper },
		);
		await expect
			.element(page.getByTestId("broadcast-casters-disconnected"))
			.toBeInTheDocument();

		feedStore.report("obs", [{ id: 2, isConnected: true, loudness: 0 }]);

		await expect
			.element(page.getByTestId("broadcast-casters-disconnected"))
			.not.toBeInTheDocument();
	});
});

function renderMixer(
	feedStore: AudioFeeds.Store,
	{ areCastersMuted = false } = {},
) {
	return render(
		() => (
			<CasterMixer
				casters={CASTERS}
				areCastersMuted={areCastersMuted}
				feedStore={feedStore}
			/>
		),
		{ wrapper: CastChannelWrapper },
	);
}

function meterLevel(userId: number) {
	return Number(
		page
			.getByTestId(`broadcast-caster-meter-${userId}`)
			.element()
			.style.getPropertyValue("--level"),
	);
}

function caster(overrides: Partial<BroadcastCaster>): BroadcastCaster {
	return {
		userId: 1,
		name: "Caster",
		pronouns: null,
		customUrl: null,
		avatarUrl: null,
		vdoNinjaUrl: "https://vdo.ninja/?view=abc123",
		isAudioOnly: false,
		volume: 80,
		...overrides,
	};
}
