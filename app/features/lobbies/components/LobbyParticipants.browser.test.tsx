import { createSignal, flush } from "solid-js";
import { expect, test } from "vitest";
import { UserCardsContext } from "~/features/user-card/components/UserCard";
import type { MainWeaponId } from "~/modules/in-game-lists/types";
import { render } from "~/utils/test-render";
import { LobbyContext } from "../lobbies-hooks";
import { LobbyParticipants } from "./LobbyParticipants";

test("keeps a weapon pool popover open when someone else signs up", async () => {
	const { screen, setData } = await renderParticipants([participant(1, [0])]);

	await screen.getByRole("img", { name: "Sploosh-o-matic" }).click();
	await expect.element(screen.getByText("Sploosh-o-matic")).toBeVisible();

	setData(lobbyData([participant(1, [0, 10]), participant(2, [])]));
	flush();

	await expect.element(screen.getByText("Player 2")).toBeInTheDocument();
	await expect.element(screen.getByText("Sploosh-o-matic")).toBeVisible();
	await expect.element(screen.getByText("Splattershot Jr.")).toBeVisible();
});

async function renderParticipants(
	participants: ReturnType<typeof participant>[],
) {
	const [data, setData] = createSignal(lobbyData(participants));

	const screen = await render(() => <LobbyParticipants />, {
		wrapper: (props) => (
			<LobbyContext
				value={{
					data,
					weapons: () => ({}) as never,
					lobbyRef: () => ({ lobbyId: 1, shareKey: null }),
				}}
			>
				<UserCardsContext value={() => undefined}>
					{props.children}
				</UserCardsContext>
			</LobbyContext>
		),
	});

	return { screen, setData };
}

function lobbyData(participants: ReturnType<typeof participant>[]) {
	return {
		lobby: {
			hostUserId: 1,
			endedAt: null,
			roomSize: 8,
			participants,
			permissions: { MANAGE: [] },
		},
		sets: [],
	} as never;
}

function participant(id: number, weaponPool: MainWeaponId[]) {
	return {
		id,
		username: `Player ${id}`,
		avatar: null,
		status: "REGISTERED",
		isSittingOut: false,
		weaponPool,
	};
}
