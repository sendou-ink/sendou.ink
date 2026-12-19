import { createSignal, Loading } from "solid-js";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { TournamentProvider } from "~/features/tournament/tournament-context";
import type { Tournament } from "~/features/tournament-bracket/core/Tournament";
import { render } from "~/utils/test-render";
import TournamentAdminRegistrationPage from "./to.$id.admin.registration.$tid";

vi.mock("../api/tournament-admin-mutations", () => ({
	upsertRegistration: async () => {},
}));
// no team -> "add new team" flow, where the roster is built via user search
vi.mock("../api/tournament-admin-queries", () => ({
	tournamentAdminRegistration: async () => ({ team: null }),
	tournamentImportableTeams: async () => ({ teams: [] }),
}));

// the search route is stood in for by the fetcher: a load answers the search
vi.mock("~/glue/fetcher", () => ({
	useFetcher: () => {
		const [data, setData] = createSignal<unknown>(undefined);

		return {
			state: () => "idle",
			data,
			submit: async () => {},
			load: async (href: string) => {
				setData(() => searchResponse(href));
			},
		};
	},
	pendingFetchers: () => 0,
	pendingSubmissions: () => 0,
}));

const tournament = {
	ctx: { id: 1, settings: { requireInGameNames: false } },
	canEditTournamentNames: (): boolean => false,
} as unknown as Tournament;

const GREY = {
	type: "user" as const,
	id: 5,
	name: "Grey",
	inGameName: null,
	avatarUrl: null,
	avatar: null,
	customUrl: null,
	plusTier: null,
};

function searchResponse(href: string) {
	// biome-ignore lint/plugin: stub standing in for the real search route, reading the request the component built
	const query = new URL(href, window.location.href).searchParams.get("q") ?? "";
	return {
		query,
		type: "users",
		results: query === GREY.name ? [GREY] : [],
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
	vi.stubGlobal("fetch", async (input: RequestInfo | URL) =>
		Response.json(searchResponse(String(input))),
	);
});

afterEach(() => {
	vi.unstubAllGlobals();
});

describe("tournament admin registration - captain label", () => {
	test("captain dropdown shows the searched player's name, not a generic placeholder", async () => {
		const screen = await renderPage();

		await userEvent.click(screen.getByRole("button", { name: "Player" }));
		await userEvent.type(
			screen.getByTestId("user-search-input").element(),
			GREY.name,
		);
		// auto-retries until the debounced search resolves
		await screen.getByTestId("user-search-item").click();

		// labelled by name, not "Player 1"
		await expect
			.poll(
				() =>
					screen
						.getByLabelText("Captain")
						.element()
						.querySelector(`option[value="${GREY.id}"]`)?.textContent,
			)
			.toBe(GREY.name);
	});
});
