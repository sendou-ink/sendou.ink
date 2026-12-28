import { query } from "@solidjs/router";
import { createSignal, flush } from "solid-js";
import { afterEach, describe, expect, test, vi } from "vitest";
import { render } from "~/utils/test-render";
import { MemberAdder } from "./MemberAdder";

const ALICE = { id: 2, username: "Alice", teamId: null };
const BOB = { id: 3, username: "Bob", teamId: null };

const server = vi.hoisted(() => ({
	answer: async (): Promise<unknown> => ({ friends: [], teams: [] }),
	calls: 0,
}));

vi.mock("../api/q-queries", async () => {
	const router = await import("@solidjs/router");

	return {
		friendsForAdding: router.query(() => {
			server.calls++;
			return server.answer();
		}, "friendsForAdding"),
	};
});
vi.mock("../api/q-mutations", () => ({ addFriend: async () => undefined }));

afterEach(() => {
	query.clear();
	server.calls = 0;
});

describe("MemberAdder", () => {
	test("the friend select is disabled until the friends have loaded", async () => {
		const { promise, resolve } = Promise.withResolvers<unknown>();
		server.answer = () => promise;
		const { screen } = await renderAdder();

		await expect.element(friendSelect(screen)).toBeDisabled();

		resolve({ friends: [ALICE, BOB], teams: [] });

		await expect.element(friendSelect(screen)).toBeEnabled();
		expect(friendSelect(screen).element().textContent).toContain("Alice");
	});

	test("the friend select stays disabled when the friends can't be loaded", async () => {
		server.answer = async () => {
			throw new Error("fetching failed");
		};
		const { screen } = await renderAdder();

		await expect.poll(() => server.calls).toBe(1);

		await expect.element(friendSelect(screen)).toBeDisabled();
		await expect
			.element(screen.getByRole("button", { name: "Copy to clipboard" }))
			.toBeVisible();
	});

	test("a friend who joined is left out without loading the friends again", async () => {
		server.answer = async () => ({ friends: [ALICE, BOB], teams: [] });
		const { screen, setMemberIds } = await renderAdder();
		await expect.element(friendSelect(screen)).toBeEnabled();

		setMemberIds([1, ALICE.id]);
		flush();

		const select = friendSelect(screen).element();
		expect(select.textContent).not.toContain("Alice");
		expect(select.textContent).toContain("Bob");
		expect(server.calls).toBe(1);
	});
});

async function renderAdder() {
	const [memberIds, setMemberIds] = createSignal([1]);
	const screen = await render(() => (
		<MemberAdder inviteCode="abc" groupMemberIds={memberIds()} />
	));

	return { screen, setMemberIds };
}

function friendSelect(screen: Awaited<ReturnType<typeof render>>) {
	return screen.getByRole("combobox");
}
