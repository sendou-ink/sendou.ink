// twin-of: TakeButton.browser.test.tsx@599046b61928

import { beforeEach, describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { createSeededSignal } from "~/hooks/seeded-signal.solid";
import { render } from "~/utils/test-render.solid";
import { DEFAULT_CAST_BROADCAST_SETTINGS } from "../broadcast-cast-constants";
import { broadcastDesignSearchParams } from "../broadcast-cast-search-params";
import type { CastBroadcastState } from "../broadcast-cast-types";
import * as DesignScenario from "../core/DesignScenario";
import { TakeButton, useTakePress } from "./TakeButton";

const posted = vi.hoisted(() => ({ forms: [] as FormData[] }));

// stub standing in for the dashboard's action, recording the Takes posted
vi.mock("~/glue/fetcher", () => ({
	useFetcher: () => ({
		data: () => undefined,
		state: () => "idle",
		submit: async (payload: FormData) => {
			if (payload.get("_action") === "TAKE") posted.forms.push(payload);
		},
		load: vi.fn(),
	}),
	pendingFetchers: () => 0,
	pendingSubmissions: () => 0,
}));

type StatePatch = Partial<
	Pick<CastBroadcastState, "takenAt" | "takenBy" | "takeId">
>;

let takes: FormData[] = posted.forms;
/** Pushes a new state to the rendered button, as the broadcast's stream does. */
let pushState: (patch: StatePatch) => void = () => {};

beforeEach(() => {
	posted.forms.length = 0;
	takes = posted.forms;
});

describe("TakeButton", () => {
	test("takes once while Enter is held on it", async () => {
		await renderButton(stateOf({ takenAt: Date.now() - 60_000 }));
		takeButton().element().focus();

		await userEvent.keyboard("{Enter>8}");
		await userEvent.keyboard("{/Enter}");

		await vi.waitFor(() => expect(takes).toHaveLength(1));
		await settle();
		expect(takes).toHaveLength(1);
	});

	test("ignores a press right after Next went on air by itself", async () => {
		await renderButton(
			stateOf({ takenAt: Date.now(), takenBy: "timer", takeId: 4 }),
		);

		await takeButton().click();

		await settle();
		expect(takes).toHaveLength(0);
	});

	test("takes once the moment after Next went on air by itself has passed", async () => {
		await renderButton(
			stateOf({ takenAt: Date.now() - 2_000, takenBy: "timer", takeId: 4 }),
		);

		await takeButton().click();

		await vi.waitFor(() => expect(takes).toHaveLength(1));
		expect(takes[0]?.get("takeId")).toBe("4");
	});
});

describe("TakeButton as Takes arrive", () => {
	test.each([
		{ why: "by itself", takenBy: "timer" },
		{ why: "by another producer", takenBy: "producer" },
	] as const)(
		"ignores a press right after Next went on air $why",
		async ({ takenBy }) => {
			await renderButton(stateOf({ takenAt: Date.now() - 60_000, takeId: 4 }));

			pushState({ takeId: 5, takenAt: Date.now(), takenBy });
			await takeButton().click();

			await settle();
			expect(takes).toHaveLength(0);
		},
	);

	test("takes again right after its own Take arrived", async () => {
		await renderButton(stateOf({ takenAt: Date.now() - 60_000, takeId: 4 }));
		await takeButton().click();
		await vi.waitFor(() => expect(takes).toHaveLength(1));

		pushState({ takeId: 5, takenAt: Date.now(), takenBy: "producer" });
		await takeButton().click();

		await vi.waitFor(() => expect(takes).toHaveLength(2));
		expect(takes[1]?.get("takeId")).toBe("5");
	});

	test("ignores a press right after Next went on air by itself as its own press was refused", async () => {
		await renderButton(stateOf({ takenAt: Date.now() - 60_000, takeId: 4 }));
		await takeButton().click();
		await vi.waitFor(() => expect(takes).toHaveLength(1));

		pushState({ takeId: 5, takenAt: Date.now(), takenBy: "timer" });
		await takeButton().click();

		await settle();
		expect(takes).toHaveLength(1);
	});
});

function takeButton() {
	return page.getByTestId("broadcast-take-button");
}

function settle() {
	return new Promise((resolve) => setTimeout(resolve, 300));
}

async function renderButton(state: CastBroadcastState) {
	await render(() => <Harness initialState={state} />);
}

function Harness(props: { initialState: CastBroadcastState }) {
	const [state, setState] = createSeededSignal(() => props.initialState);
	pushState = (patch) => setState((current) => ({ ...current, ...patch }));

	const onPress = useTakePress({ state, clockOffsetMs: () => 0 });

	return <TakeButton state={state()} canTake onPress={onPress} />;
}

function stateOf(patch: StatePatch = {}): CastBroadcastState {
	const state = DesignScenario.build({
		scenario: broadcastDesignSearchParams.parse(new URLSearchParams()),
		tournament: {
			name: "In The Zone",
			logoUrl: "/logo.png",
			organizationName: "Sendou.ink",
		},
		settings: DEFAULT_CAST_BROADCAST_SETTINGS,
		takenAt: Date.now(),
	});

	return { ...state, takenBy: "producer", ...patch };
}
