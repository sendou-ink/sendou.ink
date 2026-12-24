import type { JSX } from "@solidjs/web";
import { createSignal } from "solid-js";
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
}));

vi.mock("../api/tournament-lfg-mutations", () => ({
	setStayAsSub: ({ stayAsSub }: { stayAsSub: boolean }) => {
		mocks.submitted.push(stayAsSub);
		return mocks.answer.promise;
	},
}));

const USER_ID = 1;

const ownGroup = (isStayAsSub: boolean): LFGGroup => ({
	id: 10,
	isPlaceholder: true,
	teamName: null,
	teamAvatarUrl: null,
	note: null,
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
			weapons: null,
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

async function renderOwnGroup() {
	const [isStayAsSub, setIsStayAsSub] = createSignal(false);
	const tournament = testTournament({});

	const screen = await render(
		() => (
			<TournamentProvider tournament={tournament}>
				<LfgPage>
					<LFGGroupCard
						group={ownGroup(isStayAsSub())}
						ownGroup={ownGroup(isStayAsSub())}
					/>
				</LfgPage>
			</TournamentProvider>
		),
		{ user: { id: USER_ID, roles: [] } as never },
	);

	return {
		screen,
		setIsStayAsSub,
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
