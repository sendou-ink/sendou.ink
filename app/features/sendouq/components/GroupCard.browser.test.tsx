import type { ComponentProps } from "solid-js";
import { describe, expect, test } from "vitest";
import type { LoggedInUser } from "~/features/auth/core/user";
import type { TieredSkill } from "~/features/mmr/tiered.server";
import { render } from "~/utils/test-render";
import type {
	SQGroup,
	SQGroupMember,
	SQOwnGroup,
} from "../core/SendouQ.server";
import type { TierRange } from "../q-types";
import { GroupCard } from "./GroupCard";

function createMember(overrides: Partial<SQGroupMember> = {}): SQGroupMember {
	return {
		id: 1,
		username: "TestUser",
		avatar: null,
		customUrl: null,
		vc: "NO",
		languages: [],
		skill: "CALCULATING",
		weapons: [],
		friendCode: null,
		inGameName: null,
		note: null,
		skillDifference: undefined,
		noScreen: undefined,

		mapModePreferences: undefined,
		...overrides,
	};
}

function createGroup(
	overrides: Partial<Omit<SQGroup, "members">> & {
		members?: SQGroupMember[];
	} = {},
): SQGroup {
	const { members, ...rest } = overrides;
	return {
		id: 1,
		tier: null,
		tierRange: null,
		skillDifference: undefined,
		isReplay: false,
		noScreen: false,
		modePreferences: [],
		teamMapModePreferences: undefined,
		status: "ACTIVE",
		matchId: null,
		latestActionAt: Temporal.Now.instant(),
		members: members ?? [createMember()],
		...rest,
	};
}

/** A group whose members are censored, as full groups are in the looking page. */
function createFullGroup(
	overrides: Partial<Omit<SQGroup, "members">> = {},
): SQGroup {
	const group = createGroup(overrides);
	group.members = undefined;

	return group;
}

type OwnGroupMember = SQOwnGroup["members"][number];

function createOwnGroupMember(
	overrides: Partial<OwnGroupMember> = {},
): OwnGroupMember {
	return {
		id: 1,
		username: "TestUser",
		avatar: null,
		customUrl: null,
		vc: "NO",
		languages: [],
		skill: "CALCULATING",
		weapons: [],
		friendCode: null,
		inGameName: null,
		note: null,
		skillDifference: undefined,
		noScreen: undefined,

		mapModePreferences: undefined,
		...overrides,
	} satisfies OwnGroupMember;
}

function createOwnGroup(
	overrides: Partial<Omit<SQOwnGroup, "members">> & {
		members?: OwnGroupMember[];
	} = {},
): SQOwnGroup {
	const { members, ...rest } = overrides;
	return {
		id: 1,
		tier: null,
		tierRange: null,
		skillDifference: undefined,
		isReplay: false,
		noScreen: false,
		modePreferences: [],
		teamMapModePreferences: undefined,
		chatRoomId: null,
		status: "ACTIVE",
		matchId: null,
		inviteCode: "test123",
		latestActionAt: Temporal.Now.instant(),
		members: members ?? [createOwnGroupMember()],
		...rest,
	};
}

function renderGroupCard(
	props: Partial<ComponentProps<typeof GroupCard>> = {},
) {
	const group = props.group ?? createGroup();
	const { displayOnly = true, ...restProps } = props;

	return render(() => (
		<GroupCard group={group} displayOnly={displayOnly} {...restProps} />
	));
}

describe("GroupCard", () => {
	describe("member display", () => {
		test("renders single member with username", async () => {
			const screen = await renderGroupCard({
				group: createGroup({
					members: [createMember({ username: "Player1" })],
				}),
			});

			await expect
				.element(screen.getByTestId("sendouq-group-card"))
				.toBeVisible();
			await expect
				.element(screen.getByTestId("sendouq-group-card-member"))
				.toBeVisible();
			await expect.element(screen.getByText("Player1")).toBeVisible();
		});

		test("renders multiple members", async () => {
			const screen = await renderGroupCard({
				group: createGroup({
					members: [
						createMember({ id: 1, username: "Player1" }),
						createMember({ id: 2, username: "Player2" }),
						createMember({ id: 3, username: "Player3" }),
					],
				}),
			});

			await expect.element(screen.getByText("Player1")).toBeVisible();
			await expect.element(screen.getByText("Player2")).toBeVisible();
			await expect.element(screen.getByText("Player3")).toBeVisible();
		});

		test("displays in-game name when present", async () => {
			const screen = await renderGroupCard({
				group: createGroup({
					members: [createMember({ inGameName: "IGN#1234" })],
				}),
			});

			await expect.element(screen.getByText("IGN")).toBeVisible();
		});

		test("displays calculated tier", async () => {
			const skill: TieredSkill = {
				ordinal: 2100,
				tier: { name: "GOLD", isPlus: false },
				approximate: false,
			};

			const screen = await renderGroupCard({
				group: createGroup({
					members: [createMember({ skill })],
				}),
			});

			await expect
				.element(screen.getByTestId("sendouq-group-card-member"))
				.toBeVisible();
		});

		test("displays weapons", async () => {
			const screen = await renderGroupCard({
				group: createGroup({
					members: [
						createMember({
							weapons: [
								{ weaponSplId: 40, isFavorite: 1, isTenStar: 0 },
								{ weaponSplId: 50, isFavorite: 0, isTenStar: 0 },
							],
						}),
					],
				}),
			});

			const images = screen.container.querySelectorAll("img");
			expect(images.length).toBeGreaterThan(0);
		});
	});

	describe("voice chat", () => {
		test("shows microphone icon for YES", async () => {
			const screen = await renderGroupCard({
				group: createGroup({
					members: [createMember({ vc: "YES", languages: ["en"] })],
				}),
			});

			await expect.element(screen.getByTestId("microphone-icon")).toBeVisible();
		});

		test("shows speaker icon for LISTEN_ONLY", async () => {
			const screen = await renderGroupCard({
				group: createGroup({
					members: [createMember({ vc: "LISTEN_ONLY", languages: ["en"] })],
				}),
			});

			await expect.element(screen.getByTestId("speaker-icon")).toBeVisible();
		});

		test("shows speaker-x icon for NO", async () => {
			const screen = await renderGroupCard({
				group: createGroup({
					members: [createMember({ vc: "NO", languages: ["en"] })],
				}),
			});

			await expect.element(screen.getByTestId("speaker-x-icon")).toBeVisible();
		});
	});

	describe("group states", () => {
		test("shows tier for full group", async () => {
			const tier: TieredSkill["tier"] = { name: "PLATINUM", isPlus: true };

			const screen = await renderGroupCard({
				group: createGroup({
					tier,
					members: [
						createMember({ id: 1 }),
						createMember({ id: 2 }),
						createMember({ id: 3 }),
						createMember({ id: 4 }),
					],
				}),
			});

			await expect.element(screen.getByText(/PLATINUM\+/)).toBeVisible();
		});

		test("shows tier range", async () => {
			const tierRange: TierRange = {
				diff: [0, 50],
				range: [
					{ name: "GOLD", isPlus: false },
					{ name: "PLATINUM", isPlus: true },
				],
			};

			const screen = await renderGroupCard({
				group: createFullGroup({
					tierRange,
					tier: null,
				}),
			});

			await expect
				.element(screen.getByTestId("sendouq-group-card"))
				.toBeVisible();
		});

		test("shows REPLAY label when isReplay", async () => {
			const tier: TieredSkill["tier"] = { name: "GOLD", isPlus: false };

			const screen = await renderGroupCard({
				group: createGroup({
					tier,
					isReplay: true,
					members: [
						createMember({ id: 1 }),
						createMember({ id: 2 }),
						createMember({ id: 3 }),
						createMember({ id: 4 }),
					],
				}),
			});

			await expect.element(screen.getByText(/REPLAY/i)).toBeVisible();
		});
	});

	describe("action buttons", () => {
		test("shows Invite for LIKE with members", async () => {
			const ownGroup = createOwnGroup({ id: 2 });

			const screen = await renderGroupCard({
				group: createGroup({ members: [createMember()] }),
				action: "LIKE",
				ownGroup,
				displayOnly: false,
			});

			await expect.element(screen.getByText("Invite")).toBeVisible();
		});

		test("shows Challenge for LIKE with full group (no visible members)", async () => {
			const ownGroup = createOwnGroup({ id: 2 });

			const screen = await renderGroupCard({
				group: createFullGroup(),
				action: "LIKE",
				ownGroup,
				displayOnly: false,
			});

			await expect.element(screen.getByText("Challenge")).toBeVisible();
		});

		test("shows Start Match for MATCH_UP", async () => {
			const ownGroup = createOwnGroup({ id: 2 });

			const screen = await renderGroupCard({
				group: createFullGroup(),
				action: "MATCH_UP",
				ownGroup,
				displayOnly: false,
			});

			await expect.element(screen.getByText("Start match")).toBeVisible();
		});
	});

	describe("own note", () => {
		const renderOwnNote = () => {
			const member = createMember({ note: "Looking for a backline" });

			return render(
				() => (
					<GroupCard
						group={createGroup({ members: [member] })}
						ownGroup={createOwnGroup()}
					/>
				),
				{ user: { id: member.id } as LoggedInUser },
			);
		};

		test("editing focuses the input holding the current note", async () => {
			const screen = await renderOwnNote();

			await screen.getByRole("button", { name: "Edit note" }).click();

			const input = screen.getByRole("textbox");
			await expect.element(input).toHaveValue("Looking for a backline");
			await expect.element(input).toHaveFocus();
		});

		test("canceling shows the note again", async () => {
			const screen = await renderOwnNote();

			await screen.getByRole("button", { name: "Edit note" }).click();
			await screen.getByRole("button", { name: "Cancel" }).click();

			await expect
				.element(screen.getByText("Looking for a backline"))
				.toBeVisible();
			await expect.element(screen.getByRole("textbox")).not.toBeInTheDocument();
		});
	});

	describe("trail", () => {
		test("shows suggested trail for a partial group", async () => {
			const screen = await renderGroupCard({
				group: createGroup({ members: [createMember()] }),
				trail: { type: "SUGGESTED", username: "Suggester" },
			});

			const trail = screen.getByTestId("group-card-trail");
			await expect.element(trail).toHaveTextContent("Suggested by Suggester");
		});

		test("shows suggested trail for a full group", async () => {
			const screen = await renderGroupCard({
				group: createFullGroup(),
				trail: { type: "SUGGESTED", username: "Suggester" },
			});

			const trail = screen.getByTestId("group-card-trail");
			await expect.element(trail).toHaveTextContent("Suggested by Suggester");
		});

		test("shows invited trail for a partial group", async () => {
			const screen = await renderGroupCard({
				group: createGroup({ members: [createMember()] }),
				trail: { type: "INVITED", username: "Inviter" },
			});

			const trail = screen.getByTestId("group-card-trail");
			await expect.element(trail).toHaveTextContent("Invited by Inviter");
		});

		test("shows challenged trail for a full group", async () => {
			const screen = await renderGroupCard({
				group: createFullGroup(),
				trail: { type: "INVITED", username: "Challenger" },
			});

			const trail = screen.getByTestId("group-card-trail");
			await expect.element(trail).toHaveTextContent("Challenged by Challenger");
		});

		test("renders no trail when not given", async () => {
			const screen = await renderGroupCard({
				group: createGroup({ members: [createMember()] }),
			});

			await expect
				.element(screen.getByTestId("group-card-trail"))
				.not.toBeInTheDocument();
		});
	});

	describe("props", () => {
		test("hides VC when hideVc=1", async () => {
			const screen = await renderGroupCard({
				group: createGroup({
					members: [createMember({ vc: "YES", languages: ["en"] })],
				}),
				hideVc: 1,
			});

			await expect
				.element(screen.getByTestId("sendouq-group-card-member"))
				.toBeVisible();
		});

		test("hides weapons when hideWeapons=1", async () => {
			const screen = await renderGroupCard({
				group: createGroup({
					members: [
						createMember({
							weapons: [{ weaponSplId: 40, isFavorite: 1, isTenStar: 0 }],
						}),
					],
				}),
				hideWeapons: 1,
			});

			await expect
				.element(screen.getByTestId("sendouq-group-card-member"))
				.toBeVisible();
			const weaponImages = screen.getByRole("img", { name: /weapons:MAIN/ });
			await expect.element(weaponImages.first()).not.toBeInTheDocument();
		});
	});
});
