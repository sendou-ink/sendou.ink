import { Loading } from "solid-js";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { TournamentProvider } from "~/features/tournament/tournament-context";
import type { Tournament } from "~/features/tournament-bracket/core/Tournament";
import { render } from "~/utils/test-render";
import TournamentAdminRegistrationPage from "./to.$id.admin._teams.registration.($tid)";

const registrationMock = vi.hoisted(() => ({
	actionCallCount: 0,
	data: { team: null } as { team: unknown },
	importableTeams: (_fromTournamentId: number): Promise<unknown> =>
		Promise.resolve({ teams: [] }),
}));

vi.mock("../api/tournament-admin-mutations", () => ({
	upsertRegistration: async () => {
		registrationMock.actionCallCount += 1;
	},
}));
vi.mock("../api/tournament-admin-queries", () => ({
	tournamentAdminRegistration: async () => registrationMock.data,
	tournamentImportableTeams: (
		_tournamentId: string,
		fromTournamentId: number,
	) => registrationMock.importableTeams(fromTournamentId),
}));

vi.mock("~/features/search/api/search-queries", () => ({
	search: async ({ query }: { query: string }) => searchResponse(query),
}));

vi.mock("~/features/tournament/api/tournament-search-queries", () => ({
	tournamentSearch: async ({ query }: { query: string }) => ({
		query,
		tournaments: SEARCHABLE_TOURNAMENTS.filter(
			({ id, name }) => String(id) === query || name === query,
		),
	}),
}));

const SEARCHABLE_TOURNAMENTS = [
	{
		id: 100,
		name: "Slow Cup",
		logoUrl: "/test.avif",
		startsAt: Temporal.Instant.fromEpochMilliseconds(0),
	},
	{
		id: 200,
		name: "Fast Cup",
		logoUrl: "/test.avif",
		startsAt: Temporal.Instant.fromEpochMilliseconds(0),
	},
];

const tournament = {
	ctx: { id: 1, settings: { requireInGameNames: false } },
	canEditTournamentNames: (): boolean => false,
} as unknown as Tournament;

const SEARCHABLE_USERS = [
	{
		type: "user" as const,
		id: 1,
		name: "sanu",
		inGameName: null,
		avatarUrl: null,
		avatar: null,
		customUrl: null,
		plusTier: null,
	},
	{
		type: "user" as const,
		id: 2,
		name: "Jolt",
		inGameName: null,
		avatarUrl: null,
		avatar: null,
		customUrl: null,
		plusTier: null,
	},
];

function searchResponse(query: string) {
	return {
		query,
		type: "users",
		results: SEARCHABLE_USERS.filter(
			(user) => String(user.id) === query || user.name === query,
		),
	};
}

const pageProps = {
	params: { id: "1" },
} as unknown as Parameters<typeof TournamentAdminRegistrationPage>[0];

function renderPage() {
	return render(() => <TournamentAdminRegistrationPage {...pageProps} />, {
		wrapper: (props) => (
			<TournamentProvider tournament={tournament}>
				<Loading>{props.children}</Loading>
			</TournamentProvider>
		),
	});
}

beforeEach(() => {
	registrationMock.actionCallCount = 0;
});

const CAPTAIN_NOT_A_MEMBER_ERROR = "The captain must be one of the players";

describe("tournament admin registration - captain field", () => {
	test("removing the captain's roster row does not leave a stale captain that fails validation", async () => {
		// captain (OWNER) is the first roster member
		registrationMock.data = {
			team: {
				id: 10,
				name: "low ink buddies",
				team: undefined,
				pickupAvatarUrl: null,
				avatarImgId: null,
				members: [
					{ userId: 1, username: "sanu", inGameName: null, role: "OWNER" },
					{ userId: 2, username: "Jolt", inGameName: null, role: "MEMBER" },
				],
			},
		};

		const screen = await renderPage();

		// the non-clearable Captain <select> now shows the remaining member ("Jolt") as selected, but
		// nothing resyncs the form's ownerId still pointing at the removed user (1)
		const removeButtons = () =>
			screen.container.querySelectorAll<HTMLButtonElement>(
				'button[aria-label="Remove item"]',
			);
		await expect.poll(() => removeButtons().length).toBe(2);
		await userEvent.click(removeButtons()[0]);

		await screen.getByRole("button", { name: "Submit" }).click();

		// the shown captain IS a current player, so "the captain must be one of the players" must not block the submit
		await expect.poll(() => registrationMock.actionCallCount).toBe(1);
		await expect
			.element(screen.getByText(CAPTAIN_NOT_A_MEMBER_ERROR))
			.not.toBeInTheDocument();
	});

	test("filling the captain in by default clears the error of the empty field", async () => {
		registrationMock.data = { team: null };

		const screen = await renderPage();
		await screen.getByRole("button", { name: "Submit" }).click();
		const captain = screen.getByLabelText("Captain");
		await expect.element(captain).toHaveAttribute("aria-invalid", "true");

		await userEvent.click(
			screen.getByRole("button", { name: "Player User search" }),
		);
		await userEvent.type(
			screen.getByTestId("user-search-input").element(),
			"Jolt",
		);
		await screen.getByTestId("user-search-item").click();

		await expect.element(captain).toHaveValue("2");
		await expect.element(captain).not.toHaveAttribute("aria-invalid", "true");
	});
});

describe("tournament admin registration - tournament name field", () => {
	beforeEach(() => {
		registrationMock.data = {
			team: {
				id: 10,
				name: "low ink buddies",
				team: undefined,
				pickupAvatarUrl: null,
				avatarImgId: null,
				members: [
					{
						userId: 1,
						username: "sanu",
						inGameName: null,
						tournamentName: "Sanu",
						role: "OWNER",
					},
				],
			},
		};
	});

	test("is not shown to organizers who can't edit tournament names", async () => {
		tournament.canEditTournamentNames = () => false;

		const screen = await renderPage();

		await expect
			.element(screen.getByRole("button", { name: "Submit" }))
			.toBeInTheDocument();
		await expect
			.element(screen.getByLabelText("Tournament name"))
			.not.toBeInTheDocument();
	});

	test("shows the player's current tournament name", async () => {
		tournament.canEditTournamentNames = () => true;

		const screen = await renderPage();

		await expect
			.element(screen.getByLabelText("Tournament name"))
			.toHaveValue("Sanu");
	});
});

describe("tournament admin registration - players without an account", () => {
	beforeEach(() => {
		Object.assign(tournament, { isLan: true });
		tournament.canEditTournamentNames = () => false;
	});

	test("a LAN team can be made of a new one, who becomes the captain", async () => {
		registrationMock.data = { team: null };

		const screen = await renderPage();

		await screen.getByLabelText("Team name").fill("Walk-ins");
		await screen
			.getByRole("button", { name: "Add player without account" })
			.click();
		await screen.getByLabelText("Player without account").fill("Mika");

		await expect
			.element(screen.getByRole("option", { name: "Mika" }))
			.toBeInTheDocument();

		await screen.getByRole("button", { name: "Submit" }).click();

		await expect.poll(() => registrationMock.actionCallCount).toBe(1);
	});

	test("a new one made captain by default gives way to a player with an account added after", async () => {
		registrationMock.data = { team: null };

		const screen = await renderPage();

		await screen
			.getByRole("button", { name: "Add player without account" })
			.click();
		await screen.getByLabelText("Player without account").fill("Mika");
		await expect
			.element(screen.getByLabelText("Captain"))
			.toHaveValue("new:Mika");

		await screen.getByRole("button", { name: "Add", exact: true }).click();
		await userEvent.click(
			screen.getByRole("button", { name: "Player User search" }),
		);
		await userEvent.type(
			screen.getByTestId("user-search-input").element(),
			"Jolt",
		);
		await screen.getByTestId("user-search-item").click();

		await expect.element(screen.getByLabelText("Captain")).toHaveValue("2");
	});

	test("a new one picked back as captain by hand stays captain when a player with an account is added", async () => {
		registrationMock.data = { team: null };

		const screen = await renderPage();

		const addPlaceholder = async (name: string) => {
			await screen
				.getByRole("button", { name: "Add player without account" })
				.click();
			await screen.getByLabelText("Player without account").last().fill(name);
		};
		await addPlaceholder("Mika");
		await addPlaceholder("Nori");
		const captain = screen.getByLabelText("Captain");
		await captain.selectOptions("Nori");
		await captain.selectOptions("Mika");

		await screen.getByRole("button", { name: "Add", exact: true }).click();
		await userEvent.click(
			screen.getByRole("button", { name: "Player User search" }),
		);
		await userEvent.type(
			screen.getByTestId("user-search-input").element(),
			"Jolt",
		);
		await screen.getByTestId("user-search-item").click();

		await expect
			.element(captain.getByRole("option", { name: "Jolt" }))
			.toBeInTheDocument();
		await expect.element(captain).toHaveValue("new:Mika");
	});

	test("a new one picked as captain stays captain when their name is edited", async () => {
		registrationMock.data = {
			team: {
				id: 10,
				name: "Walk-ins",
				team: undefined,
				pickupAvatarUrl: null,
				avatarImgId: null,
				members: [
					{ userId: 1, username: "sanu", inGameName: null, role: "OWNER" },
				],
			},
		};

		const screen = await renderPage();

		await screen
			.getByRole("button", { name: "Add player without account" })
			.click();
		const nameInput = screen.getByLabelText("Player without account");
		await nameInput.fill("Mik");
		await screen.getByLabelText("Captain").selectOptions("Mik");
		await nameInput.fill("Mika");

		await expect
			.element(screen.getByLabelText("Captain"))
			.toHaveValue("new:Mika");
	});

	test("a row added after one stays a user search", async () => {
		registrationMock.data = { team: null };

		const screen = await renderPage();

		await screen
			.getByRole("button", { name: "Add player without account" })
			.click();
		await screen.getByRole("button", { name: "Add", exact: true }).click();

		await expect
			.element(screen.getByLabelText("Player without account"))
			.toBeInTheDocument();
		await expect
			.element(screen.getByLabelText("Player", { exact: true }))
			.toBeInTheDocument();
	});

	test("one on the roster shows their name for editing instead of a user search", async () => {
		registrationMock.data = {
			team: {
				id: 10,
				name: "Walk-ins",
				team: undefined,
				pickupAvatarUrl: null,
				avatarImgId: null,
				members: [
					{
						userId: 1,
						username: "Mika",
						inGameName: null,
						role: "OWNER",
						isPlaceholder: 1,
					},
				],
			},
		};

		const screen = await renderPage();

		await expect
			.element(screen.getByLabelText("Player without account"))
			.toHaveValue("Mika");
		await expect
			.element(screen.getByLabelText("Player", { exact: true }))
			.not.toBeInTheDocument();
	});

	test("can't be added to an online tournament", async () => {
		Object.assign(tournament, { isLan: false });
		registrationMock.data = { team: null };

		const screen = await renderPage();

		await expect
			.element(screen.getByRole("button", { name: "Submit" }))
			.toBeInTheDocument();
		await expect
			.element(
				screen.getByRole("button", { name: "Add player without account" }),
			)
			.not.toBeInTheDocument();
	});
});

describe("tournament admin registration - importing a team", () => {
	const importableTeam = (id: number, name: string) => ({
		id,
		name,
		avatarImgId: null,
		pickupAvatarUrl: null,
		linkedTeam: null,
		members: [],
		mapPool: null,
	});

	test("lists the teams of the tournament picked last, whichever answers last", async () => {
		registrationMock.data = { team: null };
		const slowAnswer = Promise.withResolvers<unknown>();
		registrationMock.importableTeams = (fromTournamentId) =>
			fromTournamentId === 100
				? slowAnswer.promise
				: Promise.resolve({ teams: [importableTeam(2, "Fast Team")] });

		const screen = await renderPage();
		await screen.getByRole("button", { name: "Import team" }).click();

		const pickTournament = async (name: string) => {
			await userEvent.click(
				screen.getByRole("button", { name: "Tournament search" }),
			);
			await userEvent.fill(
				screen.getByTestId("tournament-search-input").element(),
				name,
			);
			await screen
				.getByTestId("tournament-search-item")
				.filter({ hasText: name })
				.click();
		};
		await pickTournament("Slow Cup");
		await pickTournament("Fast Cup");
		await expect
			.element(screen.getByRole("option", { name: "Fast Team" }))
			.toBeInTheDocument();

		slowAnswer.resolve({ teams: [importableTeam(1, "Slow Team")] });
		await new Promise((resolve) => setTimeout(resolve, 50));

		await expect
			.element(screen.getByRole("option", { name: "Fast Team" }))
			.toBeInTheDocument();
		await expect
			.element(screen.getByRole("option", { name: "Slow Team" }))
			.not.toBeInTheDocument();
	});
});
