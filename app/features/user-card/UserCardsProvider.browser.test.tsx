import { createSignal, flush } from "solid-js";
import { afterEach, describe, expect, test, vi } from "vitest";
import type { LoggedInUser } from "~/features/auth/core/user";
import { UserProvider } from "~/features/auth/core/user";
import { render } from "~/utils/test-render";
import { UserCardsProvider, useUserCardsStore } from "./UserCardsProvider";
import type { UserCardData } from "./user-card-types";

const userCardsServer = vi.hoisted(() => ({
	calls: [] as number[][],
}));

vi.mock("./api/user-card-queries", () => ({
	userCards: async (userIds: number[]) => {
		userCardsServer.calls.push(userIds);

		return Object.fromEntries(
			userIds.map((userId) => [userId, cardOf(userId)]),
		);
	},
}));

afterEach(() => {
	userCardsServer.calls = [];
	vi.restoreAllMocks();
});

describe("UserCardsProvider", () => {
	test("loads the cards asked for within a tick with one call", async () => {
		const store = await renderStore();

		store.request([1, 2]);
		store.request([2, 3]);

		await expect.poll(() => store.card(3)?.username).toBe("User 3");
		expect(userCardsServer.calls).toEqual([[1, 2, 3]]);
	});

	test("doesn't load a card it already loaded again", async () => {
		const store = await renderStore();
		store.request([1]);
		await expect.poll(() => store.card(1)).toBeDefined();

		store.request([1, 2]);

		await expect.poll(() => store.card(2)).toBeDefined();
		expect(userCardsServer.calls).toEqual([[1], [2]]);
	});

	test("loads a card asked for again after a while anew, showing the old one meanwhile", async () => {
		const store = await renderStore();
		store.request([1]);
		await expect.poll(() => store.card(1)).toBeDefined();
		const loadedAt = Date.now();
		vi.spyOn(Date, "now").mockReturnValue(loadedAt + 10 * 60 * 1000);

		store.request([1]);

		expect(store.card(1)).toBeDefined();
		await expect.poll(() => userCardsServer.calls).toEqual([[1], [1]]);
	});

	test("refreshing a card not loaded in this tab loads nothing", async () => {
		const store = await renderStore();

		store.refresh(1);
		store.request([2]);

		await expect.poll(() => store.card(2)).toBeDefined();
		expect(userCardsServer.calls).toEqual([[2]]);
	});

	test("loads a card again when refreshed", async () => {
		const store = await renderStore();
		store.request([1]);
		await expect.poll(() => store.card(1)).toBeDefined();

		store.refresh(1);

		await expect.poll(() => userCardsServer.calls).toEqual([[1], [1]]);
	});

	test("forgets the loaded cards when the viewer changes", async () => {
		const { store, setViewer } = await renderStoreOfViewer(viewerOf(10));
		store.request([1]);
		await expect.poll(() => store.card(1)).toBeDefined();

		setViewer(viewerOf(11));
		flush();

		expect(store.card(1)).toBeUndefined();
		store.request([1]);
		await expect.poll(() => userCardsServer.calls).toEqual([[1], [1]]);
	});

	test("keeps the loaded cards when the viewer's other data changes", async () => {
		const { store, setViewer } = await renderStoreOfViewer(viewerOf(10));
		store.request([1]);
		await expect.poll(() => store.card(1)).toBeDefined();

		setViewer({ ...viewerOf(10), username: "Renamed" });
		flush();

		expect(store.card(1)).toBeDefined();
	});

	test("keeps the loaded cards when the viewer shows up after reading as logged out", async () => {
		const { store, setViewer } = await renderStoreOfViewer(undefined);
		store.request([1]);
		await expect.poll(() => store.card(1)).toBeDefined();

		setViewer(viewerOf(10));
		flush();

		expect(store.card(1)).toBeDefined();
		store.request([1]);
		expect(userCardsServer.calls).toEqual([[1]]);
	});
});

async function renderStore() {
	let store: ReturnType<typeof useUserCardsStore> | undefined;
	await render(() => (
		<StoreProbe
			onStore={(value) => {
				store = value;
			}}
		/>
	));

	return store!;
}

async function renderStoreOfViewer(initialViewer: LoggedInUser | undefined) {
	const [viewer, setViewer] = createSignal(initialViewer);
	let store: ReturnType<typeof useUserCardsStore> | undefined;
	await render(() => (
		<UserProvider user={viewer()}>
			<UserCardsProvider>
				<StoreProbe
					onStore={(value) => {
						store = value;
					}}
				/>
			</UserCardsProvider>
		</UserProvider>
	));

	return { store: store!, setViewer };
}

function StoreProbe(props: {
	onStore: (store: ReturnType<typeof useUserCardsStore>) => void;
}) {
	props.onStore(useUserCardsStore());
	return null;
}

function viewerOf(id: number) {
	return { id, roles: [] } as unknown as LoggedInUser;
}

function cardOf(userId: number): UserCardData {
	return {
		id: userId,
		username: `User ${userId}`,
		avatar: null,
		customUrl: null,
		pronouns: null,
		banner: { type: "COLOR", hexCode: "#000000" },
		shortBio: null,
		isPlaceholder: false,
		customTheme: null,
		friendCode: null,
		freeAgentPostId: null,
		stream: null,
		privateNote: null,
		stats: [],
	};
}
