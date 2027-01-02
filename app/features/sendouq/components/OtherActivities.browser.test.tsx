import { createSignal } from "solid-js";
import { beforeEach, describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import * as PersistedState from "~/modules/persisted-state/persisted-state";
import { databaseTimestampToInstant } from "~/utils/dates";
import { render } from "~/utils/test-render";
import { dismissedOtherActivitiesPersisted } from "../q-persisted";
import {
	OtherActivities,
	useOtherActivitiesVisibility,
} from "./OtherActivities";

const lobby = (id: number) => ({
	id,
	name: `Lobby ${id}`,
	startsAt: databaseTimestampToInstant(0),
	roomSize: 8 as const,
	playerCount: 4,
});

function Harness(props: { initialLobbyIds: number[] }) {
	const [lobbyIds, setLobbyIds] = createSignal(() => props.initialLobbyIds);
	const activities = () => ({
		lobbies: lobbyIds().map(lobby),
		scrims: [],
		tournaments: [],
	});
	const visibility = useOtherActivitiesVisibility(activities);

	return (
		<>
			<button
				type="button"
				onClick={() => setLobbyIds((ids) => [...ids, ids.length + 1])}
			>
				New lobby
			</button>
			{visibility.isShown() ? (
				<OtherActivities
					activities={activities()}
					now={0}
					onDismiss={visibility.dismiss}
				/>
			) : null}
		</>
	);
}

function renderHarness(initialLobbyIds: number[]) {
	return render(() => <Harness initialLobbyIds={initialLobbyIds} />);
}

const box = () => page.getByTestId("other-activities");

describe("OtherActivities", () => {
	beforeEach(() => {
		PersistedState.write(dismissedOtherActivitiesPersisted, []);
	});

	test("closing hides it, also after coming back to the page", async () => {
		const screen = await renderHarness([1]);
		await expect.element(box()).toBeVisible();

		await userEvent.click(page.getByTestId("other-activities-close"));
		await expect.element(box()).not.toBeInTheDocument();

		screen.unmount();
		await renderHarness([1]);
		await expect.element(box()).not.toBeInTheDocument();
	});

	test("reappears with every activity once a new one comes up", async () => {
		await renderHarness([1]);
		await userEvent.click(page.getByTestId("other-activities-close"));

		await userEvent.click(page.getByRole("button", { name: "New lobby" }));

		await expect.element(box()).toBeVisible();
		await expect.element(page.getByText("Lobby 1")).toBeVisible();
		await expect.element(page.getByText("Lobby 2")).toBeVisible();
	});
});
