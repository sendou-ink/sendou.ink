import type { JSX } from "@solidjs/web";
import { createSignal, flush } from "solid-js";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { TournamentProvider } from "~/features/tournament/tournament-context";
import { testTournament } from "~/features/tournament-bracket/core/tests/test-utils";
import { UserCardsContext } from "~/features/user-card/components/UserCard";
import { render } from "~/utils/test-render";
import type { TournamentLfgData } from "../api/tournament-lfg-queries";
import { LfgPageContext, useLfgPageMutations } from "../tournament-lfg-context";
import { type LFGGroup, LFGGroupCard } from "./LFGGroupCard";

const mocks = vi.hoisted(() => ({
	answer: Promise.withResolvers<unknown>(),
	submitted: [] as unknown[],
	saveNote: undefined as ((note: string | null) => void) | undefined,
}));

vi.mock("../api/tournament-lfg-mutations", () => ({
	setStayAsSub: ({ stayAsSub }: { stayAsSub: boolean }) => {
		mocks.submitted.push(stayAsSub);
		return mocks.answer.promise;
	},
	updateGroupNote: async ({ note }: { note: string | null }) => {
		mocks.saveNote?.(note);
		return null;
	},
}));

const USER_ID = 1;

const ownGroup = (
	isStayAsSub: boolean,
	note: string | null = null,
): LFGGroup => ({
	id: 10,
	isPlaceholder: true,
	teamName: null,
	teamAvatarUrl: null,
	note,
	members: [
		{
			id: USER_ID,
			username: "Player",
			avatar: null,
			customUrl: null,
			languages: [],
			vc: null,
			role: "OWNER",
			isStayAsSub,
			weapons: [
				{ weaponSplId: 0, isFavorite: false, isTenStar: false },
				{ weaponSplId: 10, isFavorite: false, isTenStar: false },
			],
			plusTier: null,
		},
	],
	permissions: {
		MANAGE_INVITATIONS: [USER_ID],
		MANAGE_ROLES: [USER_ID],
		EDIT_NOTE: [USER_ID],
		STOP_LOOKING: [USER_ID],
	},
});

beforeEach(() => {
	mocks.answer = Promise.withResolvers();
	mocks.submitted = [];
	mocks.saveNote = undefined;
});

describe("stay as sub switch", () => {
	test("turns on before the server has answered and back off when it refuses", async () => {
		const { screen, stayAsSub } = await renderOwnGroup();

		await screen.getByText("Stay as sub").click();

		await expect.element(stayAsSub()).toBeChecked();
		expect(mocks.submitted).toEqual([true]);

		mocks.answer.reject(new Error("refused"));

		await expect.element(stayAsSub()).not.toBeChecked();
	});

	test("stays on once the saved value is there", async () => {
		const { screen, stayAsSub, setIsStayAsSub } = await renderOwnGroup();

		await screen.getByText("Stay as sub").click();
		await expect.element(stayAsSub()).toBeChecked();
		setIsStayAsSub(true);
		mocks.answer.resolve(undefined);

		await mocks.answer.promise;
		await expect.element(stayAsSub()).toBeChecked();
	});
});

describe("note editor", () => {
	test("stays open with the typed text when the group is refetched", async () => {
		const { screen, setNote, setIsStayAsSub } = await renderOwnGroup();
		setNote("Old note");
		await screen.getByRole("button", { name: "Edit note" }).click();
		await screen.getByRole("textbox").fill("Half typed");

		setIsStayAsSub(true);
		flush();

		await expect.element(screen.getByRole("textbox")).toHaveValue("Half typed");
	});

	test("closes once the note is saved", async () => {
		const { screen, setNote } = await renderOwnGroup();
		mocks.saveNote = setNote;
		await screen.getByRole("button", { name: "Add note" }).click();
		await screen.getByRole("textbox").fill("New note");

		await screen.getByRole("button", { name: "Save" }).click();

		await expect.element(screen.getByText("New note")).toBeVisible();
		await expect.element(screen.getByRole("textbox")).not.toBeInTheDocument();
	});
});

test("a refetch keeps the weapon images", async () => {
	const { screen, setIsStayAsSub } = await renderOwnGroup();
	const weaponImages = () => [
		...screen.container.querySelectorAll('img[alt^="Splo"], img[alt^="Spla"]'),
	];
	const before = weaponImages();
	expect(before).toHaveLength(2);

	setIsStayAsSub(true);
	flush();

	const after = weaponImages();
	expect(before.every((image, i) => image === after[i])).toBe(true);
});

async function renderOwnGroup() {
	const [isStayAsSub, setIsStayAsSub] = createSignal(false);
	const [note, setNote] = createSignal<string | null>(null);
	const tournament = testTournament({});

	const screen = await render(
		() => (
			<TournamentProvider tournament={tournament}>
				<LfgPage>
					<LFGGroupCard
						group={ownGroup(isStayAsSub(), note())}
						ownGroup={ownGroup(isStayAsSub(), note())}
					/>
				</LfgPage>
			</TournamentProvider>
		),
		{ user: { id: USER_ID, roles: [] } as never },
	);

	return {
		screen,
		setIsStayAsSub,
		setNote,
		stayAsSub: () => screen.getByRole("switch"),
	};
}

function LfgPage(props: { children: JSX.Element }) {
	const mutations = useLfgPageMutations();

	return (
		<LfgPageContext
			value={{ data: () => ({}) as TournamentLfgData, mutations }}
		>
			<UserCardsContext value={() => ({})}>{props.children}</UserCardsContext>
		</LfgPageContext>
	);
}
