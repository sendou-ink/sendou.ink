import { beforeEach, describe, expect, test } from "vitest";
import * as TournamentFactory from "~/db/seed/factories/TournamentFactory";
import * as TournamentOrganizationFactory from "~/db/seed/factories/TournamentOrganizationFactory";
import * as TrophyFactory from "~/db/seed/factories/TrophyFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import * as XRankPlacementFactory from "~/db/seed/factories/XRankPlacementFactory";
import { db } from "~/db/sql";
import type { TournamentTierNumber } from "~/features/tournament/core/tiering";
import type { StoredWidget } from "~/features/user-page/core/widgets/types";
import * as UserRepository from "~/features/user-page/UserRepository.server";
import type { MainWeaponId } from "~/modules/in-game-lists/types";
import { SUPPORTER_MIN_PATRON_TIER } from "~/modules/permissions/utils";
import { dateToDatabaseTimestamp } from "~/utils/dates";
import { ConcurrentModificationError } from "~/utils/errors";
import * as XpTrophy from "./core/XpTrophy";
import * as TrophyRepository from "./TrophyRepository.server";
import { TROPHY_APPROVALS_REQUIRED } from "./trophies-constants";

describe("trophy approvals", () => {
	let pendingTrophyId: number;
	let reviewerIds: number[];

	beforeEach(async () => {
		const submitter = await UserFactory.create();
		reviewerIds = (
			await UserFactory.createMany(TROPHY_APPROVALS_REQUIRED + 1)
		).map((user) => user.id);
		const organization = await TournamentOrganizationFactory.create({
			ownerId: submitter.id,
		});

		const pending = await TrophyFactory.createPending({
			organizationId: organization.id,
			submitterUserId: submitter.id,
		});
		pendingTrophyId = pending.id;
	});

	test("creates the trophy exactly once when approvals exceed the required count", async () => {
		for (const userId of reviewerIds.slice(0, TROPHY_APPROVALS_REQUIRED - 1)) {
			expect(
				await TrophyRepository.addApproval({ pendingTrophyId, userId }),
			).toBe(null);
		}

		const accepted = await TrophyRepository.addApproval({
			pendingTrophyId,
			userId: reviewerIds[TROPHY_APPROVALS_REQUIRED - 1],
		});
		expect(accepted?.id).toBeTypeOf("number");

		expect(
			await TrophyRepository.addApproval({
				pendingTrophyId,
				userId: reviewerIds[TROPHY_APPROVALS_REQUIRED],
			}),
		).toBe(null);

		expect(await trophyCount()).toBe(1);
	});

	test("the named creator becomes the trophy's creator", async () => {
		const artist = await UserFactory.create();
		const submitter = await UserFactory.create();
		const organization = await TournamentOrganizationFactory.create({
			ownerId: submitter.id,
		});
		const pending = await TrophyFactory.createPending({
			organizationId: organization.id,
			submitterUserId: submitter.id,
			creatorId: artist.id,
		});

		let accepted: null | {
			id: number;
		} = null;
		for (const userId of reviewerIds.slice(0, TROPHY_APPROVALS_REQUIRED)) {
			accepted = await TrophyRepository.addApproval({
				pendingTrophyId: pending.id,
				userId,
			});
		}

		const trophy = await db
			.selectFrom("Trophy")
			.select(["creatorId", "managerId"])
			.where("id", "=", accepted!.id)
			.executeTakeFirstOrThrow();
		expect(trophy).toEqual({ creatorId: artist.id, managerId: submitter.id });
	});

	test("ignores repeated approvals from the same user", async () => {
		await TrophyRepository.addApproval({
			pendingTrophyId,
			userId: reviewerIds[0],
		});

		expect(
			await TrophyRepository.addApproval({
				pendingTrophyId,
				userId: reviewerIds[0],
			}),
		).toBe(null);

		const pending = await TrophyRepository.findPendingById(pendingTrophyId);
		expect(pending?.approvals.length).toBe(1);
		expect(await trophyCount()).toBe(0);
	});

	test("re-approval after acceptance does not create another trophy", async () => {
		for (const userId of reviewerIds.slice(0, TROPHY_APPROVALS_REQUIRED)) {
			await TrophyRepository.addApproval({ pendingTrophyId, userId });
		}

		expect(
			await TrophyRepository.addApproval({
				pendingTrophyId,
				userId: reviewerIds[0],
			}),
		).toBe(null);

		expect(await trophyCount()).toBe(1);
	});

	test("declines a pending trophy that is not accepted", async () => {
		await TrophyRepository.addApproval({
			pendingTrophyId,
			userId: reviewerIds[0],
		});

		expect(
			await TrophyRepository.declinePending({
				id: pendingTrophyId,
				reason: "reason",
				declinedByUserId: reviewerIds[1],
			}),
		).toBe(true);

		const pending = await TrophyRepository.findPendingById(pendingTrophyId);
		expect(pending?.declinedAt).not.toBe(null);
		expect(pending?.approvals.length).toBe(0);
	});

	test("does not decline an already accepted pending trophy", async () => {
		for (const userId of reviewerIds.slice(0, TROPHY_APPROVALS_REQUIRED)) {
			await TrophyRepository.addApproval({ pendingTrophyId, userId });
		}

		expect(
			await TrophyRepository.declinePending({
				id: pendingTrophyId,
				reason: "reason",
				declinedByUserId: reviewerIds[TROPHY_APPROVALS_REQUIRED],
			}),
		).toBe(false);

		const pending = await TrophyRepository.findPendingById(pendingTrophyId);
		expect(pending?.declinedAt).toBe(null);
		expect(await trophyCount()).toBe(1);
	});

	test("stays accepted even if approvals drop below the required count", async () => {
		for (const userId of reviewerIds.slice(0, TROPHY_APPROVALS_REQUIRED)) {
			await TrophyRepository.addApproval({ pendingTrophyId, userId });
		}

		// biome-ignore lint/plugin: simulates raising TROPHY_APPROVALS_REQUIRED after acceptance, which no production code path can do
		await db
			.deleteFrom("PendingTrophyApproval")
			.where("pendingTrophyId", "=", pendingTrophyId)
			.where("userId", "=", reviewerIds[0])
			.execute();

		expect(
			await TrophyRepository.addApproval({
				pendingTrophyId,
				userId: reviewerIds[TROPHY_APPROVALS_REQUIRED],
			}),
		).toBe(null);

		expect(
			await TrophyRepository.declinePending({
				id: pendingTrophyId,
				reason: "reason",
				declinedByUserId: reviewerIds[TROPHY_APPROVALS_REQUIRED],
			}),
		).toBe(false);

		expect(await trophyCount()).toBe(1);
	});

	test("approvals after a decline do not create a trophy", async () => {
		await TrophyRepository.declinePending({
			id: pendingTrophyId,
			reason: "reason",
			declinedByUserId: reviewerIds[0],
		});

		for (const userId of reviewerIds.slice(0, TROPHY_APPROVALS_REQUIRED)) {
			expect(
				await TrophyRepository.addApproval({ pendingTrophyId, userId }),
			).toBe(null);
		}

		expect(await trophyCount()).toBe(0);
	});
});

describe("trophy list tiers", () => {
	let authorId: number;
	let trophyId: number;

	beforeEach(async () => {
		const author = await UserFactory.create();
		authorId = author.id;

		const trophy = await TrophyFactory.create({ name: "Tiered Trophy" });
		trophyId = trophy.id;
	});

	test("an upcoming tournament without tier info does not hide the earned tier", async () => {
		await createTrophyTournament({ trophyId, tier: 3, startInDays: -21 });
		await createTrophyTournament({ trophyId, tier: null, startInDays: 10 });

		expect(await findTrophyByName("Tiered Trophy")).toMatchObject({ tier: 3 });
	});

	test("uses the most recent tier when multiple tournaments have one", async () => {
		await createTrophyTournament({ trophyId, tier: 5, startInDays: -30 });
		await createTrophyTournament({ trophyId, tier: 3, startInDays: -7 });

		expect(await findTrophyByName("Tiered Trophy")).toMatchObject({ tier: 3 });
	});

	test("has no tier when no linked tournament has tier info", async () => {
		await createTrophyTournament({ trophyId, tier: null, startInDays: 10 });

		expect(await findTrophyByName("Tiered Trophy")).toMatchObject({
			tier: null,
			tentativeTier: null,
		});
	});

	test("returns the start time of the next upcoming tournament", async () => {
		await createTrophyTournament({ trophyId, tier: 3, startInDays: -21 });
		await createTrophyTournament({ trophyId, tier: null, startInDays: 20 });
		await createTrophyTournament({ trophyId, tier: null, startInDays: 10 });

		const trophy = await findTrophyByName("Tiered Trophy");

		const expected = dateToDatabaseTimestamp(daysFromNow(10));
		expect(
			Math.abs((trophy?.upcomingTournamentAt ?? 0) - expected),
		).toBeLessThan(10);
	});

	test("sorts trophies with an upcoming tournament first within the same tier", async () => {
		await createTrophyTournament({ trophyId, tier: 3, startInDays: -21 });

		const upcoming = await TrophyFactory.create({ name: "Upcoming Trophy" });
		await createTrophyTournament({
			trophyId: upcoming.id,
			tier: 3,
			startInDays: -14,
		});
		await createTrophyTournament({
			trophyId: upcoming.id,
			tier: null,
			startInDays: 10,
		});

		const distant = await TrophyFactory.create({ name: "Distant Trophy" });
		await createTrophyTournament({
			trophyId: distant.id,
			tier: 3,
			startInDays: -7,
		});
		await createTrophyTournament({
			trophyId: distant.id,
			tier: null,
			startInDays: 5 * 7,
		});

		const names = (await TrophyRepository.all()).map((row) => row.name);

		expect(names).toEqual([
			"Upcoming Trophy",
			"Tiered Trophy",
			"Distant Trophy",
		]);
	});

	function createTrophyTournament({
		trophyId: forTrophyId,
		tier,
		startInDays,
	}: {
		trophyId: number;
		tier: TournamentTierNumber | null;
		startInDays: number;
	}) {
		return TournamentFactory.create(
			{
				authorId,
				startTimes: [dateToDatabaseTimestamp(daysFromNow(startInDays))],
				trophyId: forTrophyId,
			},
			tier ? { tier } : undefined,
		);
	}
});

describe("findModelById", () => {
	test("returns the model of the trophy", async () => {
		const trophy = await TrophyFactory.create({ model: "model-data" });

		expect(await TrophyRepository.findModelById(trophy.id)).toBe("model-data");
	});

	test("returns null for an unknown id", async () => {
		expect(await TrophyRepository.findModelById(999_999)).toBe(null);
	});
});

describe("findByCreatorUserId", () => {
	const users = UserFactory.pool();
	const creatorId = () => users.id(1);
	const otherCreatorId = () => users.id(2);

	beforeEach(async () => {
		await users.create(2);
	});

	test("returns only the trophies the user created", async () => {
		await TrophyFactory.create({ name: "Mine", creatorId: creatorId() });
		await TrophyFactory.create({ name: "Theirs", creatorId: otherCreatorId() });
		await TrophyFactory.create({ name: "Nobody's" });

		const trophies = await TrophyRepository.findByCreatorUserId(creatorId());

		expect(trophies.map((trophy) => trophy.name)).toEqual(["Mine"]);
	});

	test("returns an empty list for a user who created no trophies", async () => {
		expect(await TrophyRepository.findByCreatorUserId(creatorId())).toEqual([]);
	});

	test("lists the highest tier first and X Power trophies last", async () => {
		const xp = await TrophyFactory.create({
			name: "X Power",
			code: XpTrophy.code({ category: "shooters", milestone: 3000 }),
			creatorId: creatorId(),
		});
		const untiered = await TrophyFactory.create({
			name: "Untiered",
			creatorId: creatorId(),
		});
		const lowTier = await TrophyFactory.create({
			name: "Low tier",
			creatorId: creatorId(),
		});
		const highTier = await TrophyFactory.create({
			name: "High tier",
			creatorId: creatorId(),
		});
		await createTrophyTournament(lowTier.id, 5);
		await createTrophyTournament(highTier.id, 2);

		const trophies = await TrophyRepository.findByCreatorUserId(creatorId());

		expect(
			trophies.map((trophy) => [trophy.id, trophy.tier, trophy.code]),
		).toEqual([
			[highTier.id, 2, null],
			[lowTier.id, 5, null],
			[untiered.id, null, null],
			[xp.id, null, XpTrophy.code({ category: "shooters", milestone: 3000 })],
		]);
	});

	describe("favorites", () => {
		const createdIds = async (favoriteTrophyIds: number[]) =>
			(
				await TrophyRepository.findByCreatorUserId(
					creatorId(),
					favoriteTrophyIds,
				)
			).map((trophy) => trophy.id);

		let trophyIds: number[];
		let othersTrophyId: number;

		beforeEach(async () => {
			trophyIds = [];
			for (let i = 0; i < 3; i++) {
				trophyIds.push(
					(await TrophyFactory.create({ creatorId: creatorId() })).id,
				);
			}
			othersTrophyId = (
				await TrophyFactory.create({ creatorId: otherCreatorId() })
			).id;
		});

		test("puts a supporter's favorites first in the order they picked", async () => {
			await UserFactory.grant(creatorId(), {
				patronTier: SUPPORTER_MIN_PATRON_TIER,
			});

			expect(await createdIds([trophyIds[2], trophyIds[1]])).toEqual([
				trophyIds[2],
				trophyIds[1],
				trophyIds[0],
			]);
		});

		test("ignores favorites the user didn't create", async () => {
			await UserFactory.grant(creatorId(), {
				patronTier: SUPPORTER_MIN_PATRON_TIER,
			});

			expect(await createdIds([othersTrophyId, trophyIds[2]])).toEqual([
				trophyIds[2],
				trophyIds[0],
				trophyIds[1],
			]);
		});

		test("gives a non-supporter's favorites no boost", async () => {
			expect(await createdIds([trophyIds[2]])).toEqual(trophyIds);
		});
	});

	function createTrophyTournament(
		trophyId: number,
		tier: TournamentTierNumber,
	) {
		return TournamentFactory.create(
			{
				authorId: otherCreatorId(),
				startTimes: [dateToDatabaseTimestamp(daysFromNow(-7))],
				trophyId,
			},
			{ tier },
		);
	}
});

describe("existsByName", () => {
	let ownerId: number;
	let approverIds: number[];
	let organizationId: number;

	beforeEach(async () => {
		const owner = await UserFactory.create();
		ownerId = owner.id;
		approverIds = (await UserFactory.createMany(TROPHY_APPROVALS_REQUIRED)).map(
			(user) => user.id,
		);
		organizationId = (await TournamentOrganizationFactory.create({ ownerId }))
			.id;
	});

	test("updating a trophy keeping its name does not collide with its accepted submission", async () => {
		await TrophyFactory.createPending(
			{ name: "Winner's Cup", organizationId, submitterUserId: ownerId },
			{ approverUserIds: approverIds },
		);

		const trophy = await db
			.selectFrom("Trophy")
			.select("id")
			.where("name", "=", "Winner's Cup")
			.executeTakeFirstOrThrow();

		expect(
			await TrophyRepository.existsByName({
				name: "Winner's Cup",
				excludeTrophyId: trophy.id,
			}),
		).toBe(false);
	});

	test("an existing trophy's name still blocks new submissions", async () => {
		await TrophyFactory.create({ name: "Winner's Cup" });

		expect(await TrophyRepository.existsByName({ name: "Winner's Cup" })).toBe(
			true,
		);
	});

	test("a submission awaiting review blocks the name", async () => {
		await TrophyFactory.createPending({
			name: "Contested Cup",
			organizationId,
			submitterUserId: ownerId,
		});

		expect(await TrophyRepository.existsByName({ name: "Contested Cup" })).toBe(
			true,
		);
	});

	test("a declined submission does not block the name", async () => {
		await TrophyFactory.createPending(
			{ name: "Declined Cup", organizationId, submitterUserId: ownerId },
			{ declinedBy: { userId: approverIds[0], reason: "reason" } },
		);

		expect(await TrophyRepository.existsByName({ name: "Declined Cup" })).toBe(
			false,
		);
	});
});

describe("user deletion", () => {
	test("keeps their trophies and drops their approvals", async () => {
		const submitter = await UserFactory.create();
		// bare: a random profile's weapon pool would block the delete on its own
		const deleted = await UserFactory.create({ profile: null });

		const trophy = await TrophyFactory.create({
			name: "Orphaned Trophy",
			creatorId: deleted.id,
			managerId: deleted.id,
		});

		const organization = await TournamentOrganizationFactory.create({
			ownerId: submitter.id,
		});
		await TrophyFactory.createPending(
			{
				organizationId: organization.id,
				submitterUserId: submitter.id,
			},
			{ approverUserIds: [deleted.id] },
		);

		// biome-ignore lint/plugin: no production code path deletes users, the test pins the schemas on-delete behavior
		await db.deleteFrom("User").where("id", "=", deleted.id).execute();

		const orphaned = await db
			.selectFrom("Trophy")
			.select(["creatorId", "managerId"])
			.where("id", "=", trophy.id)
			.executeTakeFirstOrThrow();
		expect(orphaned).toEqual({ creatorId: null, managerId: null });

		expect(
			await db.selectFrom("PendingTrophyApproval").selectAll().execute(),
		).toEqual([]);
	});
});

async function findTrophyByName(name: string) {
	return (await TrophyRepository.all()).find((row) => row.name === name);
}

async function trophyCount() {
	const { count } = await db
		.selectFrom("Trophy")
		.select((eb) => eb.fn.countAll<number>().as("count"))
		.executeTakeFirstOrThrow();

	return count;
}

const daysFromNow = (days: number) =>
	new Date(Date.now() + days * 24 * 60 * 60 * 1000);

describe("backfill", () => {
	const users = UserFactory.pool();
	const winnerIds = () => users.ids(4);

	beforeEach(async () => {
		await users.create(8);
	});

	const createFinalized = (
		overrides: Partial<Parameters<typeof TournamentFactory.create>[0]> = {},
	) =>
		TournamentFactory.createPlayed(
			{ authorId: users.id(1), ...overrides },
			{
				tier: 3,
				teamRosters: [winnerIds(), users.ids(8).slice(4)],
				playedOut: "all",
			},
		);

	const ownersOf = (trophyId: number) =>
		db
			.selectFrom("TrophyOwner")
			.select([
				"TrophyOwner.tournamentId",
				"TrophyOwner.userId",
				"TrophyOwner.tier",
			])
			.where("TrophyOwner.trophyId", "=", trophyId)
			.orderBy("TrophyOwner.userId", "asc")
			.execute();

	test("links the trophy to the tournament and awards the chosen players at its tier", async () => {
		const trophy = await TrophyFactory.create();
		const tournament = await createFinalized();

		await TrophyRepository.backfill({
			trophyId: trophy.id,
			awards: [
				{
					tournamentId: tournament.id,
					tournamentTeamId: tournament.teams[0].id,
					userIds: winnerIds().slice(0, 2),
				},
			],
		});

		expect(
			(await TrophyRepository.findTournamentsByTrophyId(trophy.id)).map(
				(row) => row.tournamentId,
			),
		).toEqual([tournament.id]);
		expect(await ownersOf(trophy.id)).toEqual(
			winnerIds()
				.slice(0, 2)
				.map((userId) => ({ tournamentId: tournament.id, userId, tier: 3 })),
		);
	});

	test("awards nothing when one of the tournaments already has a trophy", async () => {
		const trophy = await TrophyFactory.create();
		const otherTrophy = await TrophyFactory.create();
		const withoutTrophy = await createFinalized();
		const withTrophy = await createFinalized({ trophyId: otherTrophy.id });

		await expect(
			TrophyRepository.backfill({
				trophyId: trophy.id,
				awards: [withoutTrophy, withTrophy].map((tournament) => ({
					tournamentId: tournament.id,
					tournamentTeamId: tournament.teams[0].id,
					userIds: winnerIds(),
				})),
			}),
		).rejects.toThrow(ConcurrentModificationError);

		expect(await TrophyRepository.findTournamentsByTrophyId(trophy.id)).toEqual(
			[],
		);
		expect(await ownersOf(trophy.id)).toEqual([]);
	});

	test("awards no one a special trophy", async () => {
		const trophy = await TrophyFactory.create({
			code: XpTrophy.VARIANTS[0].code,
		});
		const tournament = await createFinalized();

		await TrophyRepository.backfill({
			trophyId: trophy.id,
			awards: [
				{
					tournamentId: tournament.id,
					tournamentTeamId: tournament.teams[0].id,
					userIds: winnerIds(),
				},
			],
		});

		expect(await ownersOf(trophy.id)).toEqual([]);
	});
});

const WEAPON_POOL_WIDGET: StoredWidget = {
	id: "weapon-pool",
	settings: { weaponPool: [] },
};
const BADGES_WIDGET: StoredWidget = {
	id: "badges-owned",
	settings: { favoriteBadgeIds: [] },
};
const BIO_WIDGET: StoredWidget = { id: "bio", settings: { bio: null } };
const LAYOUT_WITH_BADGES = [
	WEAPON_POOL_WIDGET,
	BADGES_WIDGET,
	BIO_WIDGET,
	{ id: "teams" },
] satisfies StoredWidget[];
const FULL_LAYOUT = [
	WEAPON_POOL_WIDGET,
	BADGES_WIDGET,
	BIO_WIDGET,
	{ id: "builds" },
	{ id: "teams" },
] satisfies StoredWidget[];

const storedWidgetIds = async (userId: number) =>
	(await UserRepository.findStoredWidgetsByUserId(userId)).map(
		(widget) => widget.id,
	);

const hasStoredWidgets = async (userId: number) =>
	Boolean(
		await db
			.selectFrom("UserWidget")
			.select("userId")
			.where("userId", "=", userId)
			.executeTakeFirst(),
	);

describe("trophy widget of a first tournament trophy", () => {
	const users = UserFactory.pool();
	const winnerId = () => users.id(1);

	beforeEach(async () => {
		await users.create(8);
	});

	const awardTrophy = async () => {
		const trophy = await TrophyFactory.create();
		const tournament = await TournamentFactory.createPlayed(
			{ authorId: users.id(8) },
			{
				teamRosters: [users.ids(4), users.ids(8).slice(4)],
				playedOut: "all",
			},
		);

		await TrophyRepository.backfill({
			trophyId: trophy.id,
			awards: [
				{
					tournamentId: tournament.id,
					tournamentTeamId: tournament.teams[0].id,
					userIds: [winnerId()],
				},
			],
		});
	};

	test("adds the trophy widget right above the badge widget", async () => {
		await UserFactory.grant(winnerId(), { widgets: LAYOUT_WITH_BADGES });

		await awardTrophy();

		expect(await storedWidgetIds(winnerId())).toEqual([
			"weapon-pool",
			"trophies-owned",
			"badges-owned",
			"bio",
			"teams",
		]);
	});

	test("a later trophy does not bring back a trophy widget the user removed", async () => {
		await awardTrophy();
		await UserFactory.grant(winnerId(), { widgets: LAYOUT_WITH_BADGES });

		await awardTrophy();

		expect(await storedWidgetIds(winnerId())).toEqual(
			LAYOUT_WITH_BADGES.map((widget) => widget.id),
		);
	});

	test("adds nothing when the main slot is full", async () => {
		await UserFactory.grant(winnerId(), { widgets: FULL_LAYOUT });

		await awardTrophy();

		expect(await storedWidgetIds(winnerId())).toEqual(
			FULL_LAYOUT.map((widget) => widget.id),
		);
	});

	test("adds it to a supporter's layout that would be full for others", async () => {
		await UserFactory.grant(winnerId(), {
			widgets: FULL_LAYOUT,
			patronTier: SUPPORTER_MIN_PATRON_TIER,
		});

		await awardTrophy();

		expect(await storedWidgetIds(winnerId())).toContain("trophies-owned");
	});

	test("leaves a user on the default layout without saved widgets", async () => {
		await awardTrophy();

		expect(await hasStoredWidgets(winnerId())).toBe(false);
	});
});

describe("X Power trophies", () => {
	const SPLATTERSHOT = 40;
	const SPLASH_O_MATIC = 20;
	const SPLAT_CHARGER = 2010;

	const users = UserFactory.pool();
	const playerId = () => users.id(1);
	const otherPlayerId = () => users.id(2);

	let trophyIdByCode: Map<string, number>;

	beforeEach(async () => {
		await users.create(2);
		trophyIdByCode = new Map(
			(await TrophyFactory.createXpTrophies()).map((trophy) => [
				trophy.code,
				trophy.id,
			]),
		);
	});

	const place = (args: {
		userId?: number;
		weaponSplId: MainWeaponId;
		power: number;
		region?: "WEST" | "JPN";
	}) =>
		XRankPlacementFactory.create({
			playerUserId: args.userId,
			playerSplId: args.userId ? undefined : "unlinked-player",
			weaponSplId: args.weaponSplId,
			power: args.power,
			...(args.region ? { region: args.region } : {}),
		});

	const ownedCodes = async (userId: number) =>
		(
			await db
				.selectFrom("SpecialTrophyOwner")
				.innerJoin("Trophy", "Trophy.id", "SpecialTrophyOwner.trophyId")
				.select("Trophy.code")
				.where("SpecialTrophyOwner.userId", "=", userId)
				.orderBy("Trophy.code", "asc")
				.execute()
		).map((row) => row.code);

	describe("syncSpecialTrophies", () => {
		test("awards the highest milestone reached per weapon category", async () => {
			await place({
				userId: playerId(),
				weaponSplId: SPLATTERSHOT,
				power: 3100,
			});
			await place({
				userId: playerId(),
				weaponSplId: SPLASH_O_MATIC,
				power: 3520,
			});
			await place({
				userId: playerId(),
				weaponSplId: SPLAT_CHARGER,
				power: 3210,
			});

			await TrophyRepository.syncSpecialTrophies();

			expect(await ownedCodes(playerId())).toEqual([
				"xp-chargers-3200",
				"xp-shooters-3500",
			]);
		});

		test("awards nothing below the lowest milestone", async () => {
			await place({
				userId: playerId(),
				weaponSplId: SPLATTERSHOT,
				power: 2999,
			});

			await TrophyRepository.syncSpecialTrophies();

			expect(await ownedCodes(playerId())).toEqual([]);
		});

		test("awards nothing for placements of players no user linked", async () => {
			await place({ weaponSplId: SPLATTERSHOT, power: 3600 });

			await TrophyRepository.syncSpecialTrophies();

			expect(
				await db.selectFrom("SpecialTrophyOwner").select("userId").execute(),
			).toEqual([]);
		});

		test("moves an owner up when they reach a higher milestone", async () => {
			await place({
				userId: playerId(),
				weaponSplId: SPLATTERSHOT,
				power: 3100,
			});
			await TrophyRepository.syncSpecialTrophies();

			await place({
				userId: playerId(),
				weaponSplId: SPLATTERSHOT,
				power: 3300,
			});
			await TrophyRepository.syncSpecialTrophies();

			expect(await ownedCodes(playerId())).toEqual(["xp-shooters-3200"]);
		});
	});

	describe("findByOwnerUserId", () => {
		test("shows the division each X Power trophy was won in, Takoroka over Tentatek", async () => {
			await place({
				userId: playerId(),
				weaponSplId: SPLATTERSHOT,
				power: 3620,
				region: "WEST",
			});
			await place({
				userId: playerId(),
				weaponSplId: SPLASH_O_MATIC,
				power: 3540,
				region: "JPN",
			});
			await place({
				userId: playerId(),
				weaponSplId: SPLAT_CHARGER,
				power: 3050,
				region: "WEST",
			});
			await TrophyRepository.syncSpecialTrophies();

			const trophies = await TrophyRepository.findByOwnerUserId(playerId(), {
				favoriteTrophyIds: [],
				hiddenTrophyIds: [],
			});

			expect(
				trophies
					.map((trophy) => ({ code: trophy.code, division: trophy.division }))
					.toSorted((a, b) => (a.code ?? "").localeCompare(b.code ?? "")),
			).toEqual([
				{ code: "xp-chargers-3000", division: "WEST" },
				{ code: "xp-shooters-3500", division: "JPN" },
			]);
		});
	});

	describe("findByOwnerUserId favorites and hidden", () => {
		const SPLAT_ROLLER = 1010;

		const shootersId = () => trophyIdByCode.get("xp-shooters-3000")!;
		const rollersId = () => trophyIdByCode.get("xp-rollers-3000")!;
		const chargersId = () => trophyIdByCode.get("xp-chargers-3000")!;

		const ownedIds = async ({
			favoriteTrophyIds = [],
			hiddenTrophyIds = [],
		}: {
			favoriteTrophyIds?: number[];
			hiddenTrophyIds?: number[];
		}) =>
			(
				await TrophyRepository.findByOwnerUserId(playerId(), {
					favoriteTrophyIds,
					hiddenTrophyIds,
				})
			).map((trophy) => trophy.id);

		beforeEach(async () => {
			for (const weaponSplId of [
				SPLATTERSHOT,
				SPLAT_ROLLER,
				SPLAT_CHARGER,
			] as const) {
				await place({ userId: playerId(), weaponSplId, power: 3050 });
			}
			await TrophyRepository.syncSpecialTrophies();
		});

		test("leaves out hidden trophies, which the including hidden variant still returns", async () => {
			expect(await ownedIds({ hiddenTrophyIds: [rollersId()] })).not.toContain(
				rollersId(),
			);
			expect(
				(
					await TrophyRepository.findByOwnerUserIdIncludingHidden(playerId())
				).map((trophy) => trophy.id),
			).toContain(rollersId());
		});

		test("puts a supporter's favorites first in the order they picked", async () => {
			await UserFactory.grant(playerId(), {
				patronTier: SUPPORTER_MIN_PATRON_TIER,
			});

			expect(
				await ownedIds({ favoriteTrophyIds: [shootersId(), chargersId()] }),
			).toEqual([shootersId(), chargersId(), rollersId()]);
		});

		test("gives a non-supporter's favorites no boost", async () => {
			const newestFirst = [shootersId(), rollersId(), chargersId()].toSorted(
				(a, b) => b - a,
			);

			expect(await ownedIds({ favoriteTrophyIds: [newestFirst[2]] })).toEqual(
				newestFirst,
			);
		});
	});

	describe("findXpWeaponCountsById", () => {
		test("counts the owners who reached the milestone with each weapon", async () => {
			await place({
				userId: playerId(),
				weaponSplId: SPLATTERSHOT,
				power: 3550,
			});
			await place({
				userId: playerId(),
				weaponSplId: SPLASH_O_MATIC,
				power: 3510,
			});
			await place({
				userId: otherPlayerId(),
				weaponSplId: SPLATTERSHOT,
				power: 3600,
			});
			// below the milestone, so not what got them the trophy
			await place({
				userId: otherPlayerId(),
				weaponSplId: SPLASH_O_MATIC,
				power: 3100,
			});
			await TrophyRepository.syncSpecialTrophies();

			const counts = await TrophyRepository.findXpWeaponCountsById({
				trophyId: trophyIdByCode.get("xp-shooters-3500")!,
				weaponIds: XpTrophy.categoryWeaponIds("shooters"),
				milestone: 3500,
			});

			expect(counts).toEqual([
				{ weaponSplId: SPLATTERSHOT, ownerCount: 2 },
				{ weaponSplId: SPLASH_O_MATIC, ownerCount: 1 },
			]);
		});
	});

	describe("trophy widget settings of a new milestone", () => {
		const trophySettings = async (userId: number) =>
			(await UserRepository.findStoredWidgetsByUserId(userId)).find(
				(widget) => widget.id === "trophies-owned",
			)?.settings;

		const reachMilestone = async (power: number) => {
			await place({ userId: playerId(), weaponSplId: SPLATTERSHOT, power });
			await TrophyRepository.syncSpecialTrophies();
		};

		const id = (code: string) => trophyIdByCode.get(code)!;

		const grantTrophySettings = (settings: {
			favoriteTrophyIds: number[];
			hiddenTrophyIds: number[];
		}) =>
			UserFactory.grant(playerId(), {
				widgets: [WEAPON_POOL_WIDGET, { id: "trophies-owned", settings }],
			});

		test("keeps a hidden trophy hidden at the higher milestone", async () => {
			await reachMilestone(3100);
			await grantTrophySettings({
				favoriteTrophyIds: [],
				hiddenTrophyIds: [id("xp-shooters-3000")],
			});

			await reachMilestone(3300);

			expect(await trophySettings(playerId())).toEqual({
				favoriteTrophyIds: [],
				hiddenTrophyIds: [id("xp-shooters-3200")],
			});
		});

		test("keeps a favorite trophy a favorite at the higher milestone", async () => {
			await reachMilestone(3100);
			await grantTrophySettings({
				favoriteTrophyIds: [id("xp-chargers-3000"), id("xp-shooters-3000")],
				hiddenTrophyIds: [],
			});

			await reachMilestone(3300);

			expect(await trophySettings(playerId())).toEqual({
				favoriteTrophyIds: [id("xp-chargers-3000"), id("xp-shooters-3200")],
				hiddenTrophyIds: [],
			});
		});

		test("leaves the settings of other players alone", async () => {
			await reachMilestone(3100);
			await UserFactory.grant(otherPlayerId(), {
				widgets: [
					{
						id: "trophies-owned",
						settings: {
							favoriteTrophyIds: [],
							hiddenTrophyIds: [id("xp-shooters-3000")],
						},
					},
				],
			});

			await reachMilestone(3300);

			expect(await trophySettings(otherPlayerId())).toEqual({
				favoriteTrophyIds: [],
				hiddenTrophyIds: [id("xp-shooters-3000")],
			});
		});
	});

	describe("trophy widget of a first X Power trophy", () => {
		test("adds the trophy widget right above the badge widget", async () => {
			await UserFactory.grant(playerId(), { widgets: LAYOUT_WITH_BADGES });
			await place({
				userId: playerId(),
				weaponSplId: SPLATTERSHOT,
				power: 3100,
			});

			await TrophyRepository.syncSpecialTrophies();

			expect(await storedWidgetIds(playerId())).toEqual([
				"weapon-pool",
				"trophies-owned",
				"badges-owned",
				"bio",
				"teams",
			]);
		});

		test("moving up a milestone does not bring back a trophy widget the user removed", async () => {
			await place({
				userId: playerId(),
				weaponSplId: SPLATTERSHOT,
				power: 3100,
			});
			await TrophyRepository.syncSpecialTrophies();
			await UserFactory.grant(playerId(), { widgets: LAYOUT_WITH_BADGES });

			await place({
				userId: playerId(),
				weaponSplId: SPLATTERSHOT,
				power: 3300,
			});
			await TrophyRepository.syncSpecialTrophies();

			expect(await storedWidgetIds(playerId())).toEqual(
				LAYOUT_WITH_BADGES.map((widget) => widget.id),
			);
		});
	});
});
