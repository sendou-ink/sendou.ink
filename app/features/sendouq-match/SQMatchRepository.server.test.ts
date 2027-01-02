import { beforeEach, describe, expect, test, vi } from "vitest";
import { backdate } from "~/db/seed/core/backdate";
import * as SplatoonFaker from "~/db/seed/core/SplatoonFaker";
import * as SQGroupFactory from "~/db/seed/factories/SQGroupFactory";
import * as SQMatchFactory from "~/db/seed/factories/SQMatchFactory";
import * as SQReportedWeaponFactory from "~/db/seed/factories/SQReportedWeaponFactory";
import * as TournamentFactory from "~/db/seed/factories/TournamentFactory";
import * as TournamentTeamFactory from "~/db/seed/factories/TournamentTeamFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import { db } from "~/db/sql";
import * as Seasons from "~/features/mmr/core/Seasons";
import {
	FULL_GROUP_SIZE,
	SENDOUQ_BEST_OF,
} from "~/features/sendouq/q-constants";
import * as SQGroupRepository from "~/features/sendouq/SQGroupRepository.server";
import * as TournamentRepository from "~/features/tournament/TournamentRepository.server";
import type { TournamentSummary } from "~/features/tournament-bracket/core/summarizer.server";
import { timeAgo, timeFromNow } from "~/utils/dates";
import { invariant } from "~/utils/invariant";
import { withUserId } from "~/utils/Test";
import * as GroupMatchContinueVoteRepository from "./GroupMatchContinueVoteRepository.server";
import * as PlayerStatRepository from "./PlayerStatRepository.server";
import * as ReportedWeaponRepository from "./ReportedWeaponRepository.server";
import * as SQMatchRepository from "./SQMatchRepository.server";

const setupMatch = async ({
	isMatchmade,
	...options
}: {
	createdAt?: Temporal.Instant | Temporal.Instant;
	isMatchmade?: boolean;
	isReported?: boolean;
} = {}) => {
	const users = await UserFactory.createMany(FULL_GROUP_SIZE * 2);
	const alphaMembers = users.slice(0, FULL_GROUP_SIZE);
	const bravoMembers = users.slice(FULL_GROUP_SIZE);

	const match = await SQMatchFactory.create(
		{
			alphaUserIds: alphaMembers.map((member) => member.id),
			bravoUserIds: bravoMembers.map((member) => member.id),
			isMatchmade,
		},
		options,
	);

	return {
		match,
		alphaGroupId: match.alphaGroup.id,
		bravoGroupId: match.bravoGroup.id,
		alphaMembers,
		bravoMembers,
	};
};

const fetchMapResults = async (matchId: number) => {
	return db
		.selectFrom("GroupMatchMap")
		.selectAll()
		.where("matchId", "=", matchId)
		.orderBy("index", "asc")
		.execute();
};

const countReportedMaps = async (matchId: number) => {
	const maps = await fetchMapResults(matchId);

	return maps.filter((m) => m.winnerGroupId !== null).length;
};

const fetchGroup = async (groupId: number) => {
	return db
		.selectFrom("Group")
		.selectAll()
		.where("id", "=", groupId)
		.executeTakeFirst();
};

const fetchSkills = async (matchId: number) => {
	return db
		.selectFrom("Skill")
		.selectAll()
		.where("groupMatchId", "=", matchId)
		.execute();
};

const fetchChatRoom = async (chatRoomId: number) => {
	return db
		.selectFrom("ChatRoom")
		.selectAll()
		.where("id", "=", chatRoomId)
		.executeTakeFirstOrThrow();
};

/** Reports every map as won by alpha and has bravo confirm the score. */
const playOutMatch = async (setup: Awaited<ReturnType<typeof setupMatch>>) => {
	let reportedCount = 0;
	let result = await SQMatchRepository.reportMapWinner({
		match: (await SQMatchRepository.findById(setup.match.id))!,
		winnerId: setup.alphaGroupId,
		reportedByUserId: setup.alphaMembers[0].id,
		reportedCount,
	});
	while (result.status === "MAP_REPORTED") {
		reportedCount++;
		result = await SQMatchRepository.reportMapWinner({
			match: (await SQMatchRepository.findById(setup.match.id))!,
			winnerId: setup.alphaGroupId,
			reportedByUserId: setup.alphaMembers[0].id,
			reportedCount,
		});
	}
	expect(result.status).toBe("MATCH_REPORTED");

	return SQMatchRepository.reportMapWinner({
		match: (await SQMatchRepository.findById(setup.match.id))!,
		winnerId: setup.alphaGroupId,
		reportedByUserId: setup.bravoMembers[0].id,
		reportedCount: reportedCount + 1,
	});
};

describe("insert", () => {
	test("creates an SQ_MATCH chat room owned by the match", async () => {
		const { match } = await setupMatch();

		expect(match.chatRoomId).toEqual(expect.any(Number));

		const room = await db
			.selectFrom("ChatRoom")
			.selectAll()
			.where("id", "=", match.chatRoomId!)
			.executeTakeFirstOrThrow();
		expect(room.type).toBe("SQ_MATCH");
	});

	test("deletes the matched groups' pending likes and suggestions", async () => {
		const users = await UserFactory.createMany(FULL_GROUP_SIZE * 2 + 1);
		const alphaMembers = users.slice(0, FULL_GROUP_SIZE);
		const bravoMembers = users.slice(FULL_GROUP_SIZE, FULL_GROUP_SIZE * 2);
		const bystander = users[FULL_GROUP_SIZE * 2];

		const alphaGroup = await SQGroupFactory.create({
			memberUserIds: alphaMembers.map((member) => member.id),
		});
		const bravoGroup = await SQGroupFactory.create({
			memberUserIds: bravoMembers.map((member) => member.id),
		});
		const bystanderGroup = await SQGroupFactory.create({
			memberUserIds: [bystander.id],
		});

		await SQGroupRepository.insertLike({
			likerGroupId: bystanderGroup.id,
			targetGroupId: alphaGroup.id,
			createdByUserId: bystander.id,
		});
		await SQGroupRepository.insertLike({
			likerGroupId: bravoGroup.id,
			targetGroupId: bystanderGroup.id,
			createdByUserId: bravoMembers[0].id,
		});
		await SQGroupRepository.insertSuggestion({
			suggesterGroupId: alphaGroup.id,
			targetGroupId: bystanderGroup.id,
			createdByUserId: alphaMembers[0].id,
		});

		await SQMatchRepository.insert({
			alphaGroupId: alphaGroup.id,
			bravoGroupId: bravoGroup.id,
			mapList: SplatoonFaker.mapList(SENDOUQ_BEST_OF).map((map) => ({
				...map,
				source: "BOTH" as const,
			})),
			tiers: { groups: [] },
		});

		const likes = await db.selectFrom("GroupLike").selectAll().execute();
		const suggestions = await db
			.selectFrom("GroupSuggestion")
			.selectAll()
			.execute();

		expect(likes).toHaveLength(0);
		expect(suggestions).toHaveLength(0);
	});
});

describe("lockMatchWithoutSkillChange", () => {
	test("inserts dummy skill to lock match", async () => {
		const { match } = await setupMatch();

		await SQMatchRepository.lockMatchWithoutSkillChange(match);

		const skills = await fetchSkills(match.id);
		expect(skills).toHaveLength(1);
		expect(skills[0].season).toBe(-1);
		expect(skills[0].mu).toBe(-1);
		expect(skills[0].sigma).toBe(-1);
		expect(skills[0].ordinal).toBe(-1);
		expect(skills[0].userId).toBeNull();
	});

	test("stamps the dummy skill with the time of locking", async () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		try {
			const { match } = await setupMatch();
			vi.setSystemTime(timeFromNow({ hours: 1 }).epochMilliseconds);

			await SQMatchRepository.lockMatchWithoutSkillChange(match);

			const skills = await fetchSkills(match.id);
			expect(skills[0].createdAt).toEqual(
				Temporal.Now.instant().round({
					smallestUnit: "second",
					roundingMode: "floor",
				}),
			);
		} finally {
			vi.useRealTimers();
		}
	});

	test("marks the chat room inactive", async () => {
		const { match } = await setupMatch();

		await SQMatchRepository.lockMatchWithoutSkillChange(match);

		expect((await fetchChatRoom(match.chatRoomId!)).inactive).toBe(1);
	});

	test("deletes the match's reported weapons", async () => {
		const { match, alphaMembers } = await setupMatch();
		await SQReportedWeaponFactory.createMany(1, () => ({
			groupMatchId: match.id,
			mapIndex: 0,
			userId: alphaMembers[0].id,
		}));

		await SQMatchRepository.lockMatchWithoutSkillChange(match);

		expect(await ReportedWeaponRepository.findByMatchId(match.id)).toBeNull();
	});
});

describe("staffCancelMatch", () => {
	let setup: Awaited<ReturnType<typeof setupMatch>>;

	beforeEach(async () => {
		setup = await setupMatch();
	});

	test("cant cancel a locked match", async () => {
		await SQMatchRepository.lockMatchWithoutSkillChange(setup.match);

		const result = await withUserId(setup.alphaMembers[0].id, () =>
			SQMatchRepository.staffCancelMatch(setup.match.id),
		);

		expect(result.status).toBe("CANT_CANCEL");
	});

	test("locks match without applying SP changes", async () => {
		const result = await withUserId(setup.alphaMembers[0].id, () =>
			SQMatchRepository.staffCancelMatch(setup.match.id),
		);

		expect(result.status).toBe("CANCEL_CONFIRMED");

		const alphaGroup = await fetchGroup(setup.alphaGroupId);
		const bravoGroup = await fetchGroup(setup.bravoGroupId);
		expect(alphaGroup?.status).toBe("INACTIVE");
		expect(bravoGroup?.status).toBe("INACTIVE");

		const skills = await fetchSkills(setup.match.id);
		const realSkills = skills.filter((s) => s.season !== -1);
		expect(realSkills).toHaveLength(0);
		expect(skills).toHaveLength(1);
		expect(skills[0].season).toBe(-1);

		const maps = await fetchMapResults(setup.match.id);
		for (const map of maps) {
			expect(map.winnerGroupId).toBeNull();
		}
	});

	test("deletes a pending cancel request's report", async () => {
		await SQMatchRepository.requestCancelMatch({
			matchId: setup.match.id,
			requestedByUserId: setup.alphaMembers[0].id,
			reason: "Reason",
			nominatedUserIds: [setup.bravoMembers[0].id],
		});

		const result = await withUserId(setup.alphaMembers[0].id, () =>
			SQMatchRepository.staffCancelMatch(setup.match.id),
		);

		expect(result.status).toBe("CANCEL_CONFIRMED");
		expect(await fetchCancelReports(setup.match.id)).toHaveLength(0);

		const match = await SQMatchRepository.findById(setup.match.id);
		expect(match?.cancelRequestedByUserId).toBeNull();
	});
});

const fetchCancelReports = async (matchId: number) => {
	return db
		.selectFrom("GroupMatchCancelReport")
		.selectAll()
		.where("groupMatchId", "=", matchId)
		.orderBy("id", "asc")
		.execute();
};

const fetchNominatedUserIds = async (cancelReportId: number) => {
	const rows = await db
		.selectFrom("GroupMatchCancelReportPlayer")
		.select("userId")
		.where("cancelReportId", "=", cancelReportId)
		.orderBy("userId", "asc")
		.execute();

	return rows.map((row) => row.userId);
};

const cancelMatchViaBothTeams = async (
	setup: Awaited<ReturnType<typeof setupMatch>>,
	{ nominatedUserIds }: { nominatedUserIds: number[] },
) => {
	await SQMatchRepository.requestCancelMatch({
		matchId: setup.match.id,
		requestedByUserId: setup.alphaMembers[0].id,
		reason: "Requester reason",
		nominatedUserIds,
	});
	await SQMatchRepository.acceptCancelMatch({
		matchId: setup.match.id,
		acceptedByUserId: setup.bravoMembers[0].id,
		reason: "Accepter reason",
		nominatedUserIds,
	});
};

describe("requestCancelMatch", () => {
	test("stores the requesting team's cancel report with nominated players", async () => {
		const setup = await setupMatch();
		const nominated = [setup.alphaMembers[0].id, setup.bravoMembers[1].id];

		const result = await SQMatchRepository.requestCancelMatch({
			matchId: setup.match.id,
			requestedByUserId: setup.alphaMembers[0].id,
			reason: "Disconnect on both sides",
			nominatedUserIds: nominated,
		});

		expect(result.status).toBe("REQUESTED");

		const reports = await fetchCancelReports(setup.match.id);
		expect(reports).toHaveLength(1);
		expect(reports[0].groupId).toBe(setup.alphaGroupId);
		expect(reports[0].authorUserId).toBe(setup.alphaMembers[0].id);
		expect(reports[0].reason).toBe("Disconnect on both sides");
		expect(await fetchNominatedUserIds(reports[0].id)).toEqual(
			nominated.sort((a, b) => a - b),
		);
	});

	test("second request does not duplicate the report", async () => {
		const setup = await setupMatch();

		await SQMatchRepository.requestCancelMatch({
			matchId: setup.match.id,
			requestedByUserId: setup.alphaMembers[0].id,
			reason: "First",
			nominatedUserIds: [setup.alphaMembers[0].id],
		});
		const result = await SQMatchRepository.requestCancelMatch({
			matchId: setup.match.id,
			requestedByUserId: setup.alphaMembers[1].id,
			reason: "Second",
			nominatedUserIds: [setup.alphaMembers[1].id],
		});

		expect(result.status).toBe("ALREADY_REQUESTED");
		expect(await fetchCancelReports(setup.match.id)).toHaveLength(1);
	});
});

describe("refuseCancelMatch", () => {
	test("deletes the requester's cancel report", async () => {
		const setup = await setupMatch();

		await SQMatchRepository.requestCancelMatch({
			matchId: setup.match.id,
			requestedByUserId: setup.alphaMembers[0].id,
			reason: "Reason",
			nominatedUserIds: [setup.alphaMembers[0].id],
		});
		const result = await SQMatchRepository.refuseCancelMatch({
			matchId: setup.match.id,
			refusedByUserId: setup.bravoMembers[0].id,
		});

		expect(result.status).toBe("REFUSED");
		expect(await fetchCancelReports(setup.match.id)).toHaveLength(0);
	});
});

describe("acceptCancelMatch", () => {
	test("stores the accepting team's cancel report and locks the match", async () => {
		const setup = await setupMatch();

		await SQMatchRepository.requestCancelMatch({
			matchId: setup.match.id,
			requestedByUserId: setup.alphaMembers[0].id,
			reason: "Requester reason",
			nominatedUserIds: [setup.bravoMembers[0].id],
		});
		const result = await SQMatchRepository.acceptCancelMatch({
			matchId: setup.match.id,
			acceptedByUserId: setup.bravoMembers[0].id,
			reason: "Accepter reason",
			nominatedUserIds: [setup.bravoMembers[0].id, setup.bravoMembers[1].id],
		});

		expect(result.status).toBe("ACCEPTED");

		const skills = await fetchSkills(setup.match.id);
		expect(skills).toHaveLength(1);
		expect(skills[0].season).toBe(-1);

		const reports = await fetchCancelReports(setup.match.id);
		expect(reports).toHaveLength(2);
		// requester's report first
		expect(reports[0].groupId).toBe(setup.alphaGroupId);
		expect(reports[1].groupId).toBe(setup.bravoGroupId);
		expect(reports[1].reason).toBe("Accepter reason");
		expect(await fetchNominatedUserIds(reports[1].id)).toEqual(
			[setup.bravoMembers[0].id, setup.bravoMembers[1].id].sort(
				(a, b) => a - b,
			),
		);
	});

	test("votes the one player both teams nominated out of their group's requeue", async () => {
		const setup = await setupMatch({ isMatchmade: true });
		const blamed = setup.alphaMembers[1];

		await SQMatchRepository.requestCancelMatch({
			matchId: setup.match.id,
			requestedByUserId: setup.alphaMembers[0].id,
			reason: "Requester reason",
			nominatedUserIds: [blamed.id],
		});
		await SQMatchRepository.acceptCancelMatch({
			matchId: setup.match.id,
			acceptedByUserId: setup.bravoMembers[0].id,
			reason: "Accepter reason",
			nominatedUserIds: [blamed.id, setup.bravoMembers[0].id],
		});

		const votes = await fetchContinueVotes(setup);
		expect(votes).toHaveLength(1);
		expect(votes[0].groupId).toBe(setup.alphaGroupId);
		expect(votes[0].userId).toBe(blamed.id);
		expect(votes[0].isContinuing).toBe(false);
	});

	test("leaves the requeue to a plain vote when the teams nominate different players", async () => {
		const setup = await setupMatch({ isMatchmade: true });

		await SQMatchRepository.requestCancelMatch({
			matchId: setup.match.id,
			requestedByUserId: setup.alphaMembers[0].id,
			reason: "Requester reason",
			nominatedUserIds: [setup.bravoMembers[0].id],
		});
		await SQMatchRepository.acceptCancelMatch({
			matchId: setup.match.id,
			acceptedByUserId: setup.bravoMembers[0].id,
			reason: "Accepter reason",
			nominatedUserIds: [setup.alphaMembers[0].id],
		});

		expect(await fetchContinueVotes(setup)).toEqual([]);
	});

	test("leaves the requeue to a plain vote when the teams agree on several players", async () => {
		const setup = await setupMatch({ isMatchmade: true });
		const blamed = [setup.alphaMembers[1].id, setup.bravoMembers[1].id];

		await SQMatchRepository.requestCancelMatch({
			matchId: setup.match.id,
			requestedByUserId: setup.alphaMembers[0].id,
			reason: "Requester reason",
			nominatedUserIds: blamed,
		});
		await SQMatchRepository.acceptCancelMatch({
			matchId: setup.match.id,
			acceptedByUserId: setup.bravoMembers[0].id,
			reason: "Accepter reason",
			nominatedUserIds: blamed,
		});

		expect(await fetchContinueVotes(setup)).toEqual([]);
	});

	test("leaves an invite-made group free to look again with the nominated player", async () => {
		const setup = await setupMatch();
		const blamed = setup.alphaMembers[1];

		await SQMatchRepository.requestCancelMatch({
			matchId: setup.match.id,
			requestedByUserId: setup.alphaMembers[0].id,
			reason: "Requester reason",
			nominatedUserIds: [blamed.id],
		});
		await SQMatchRepository.acceptCancelMatch({
			matchId: setup.match.id,
			acceptedByUserId: setup.bravoMembers[0].id,
			reason: "Accepter reason",
			nominatedUserIds: [blamed.id],
		});

		expect(await fetchContinueVotes(setup)).toEqual([]);
	});
});

const fetchContinueVotes = (setup: {
	alphaGroupId: number;
	bravoGroupId: number;
}) =>
	GroupMatchContinueVoteRepository.findAllByGroupIds([
		setup.alphaGroupId,
		setup.bravoGroupId,
	]);

describe("finalizeMatch", () => {
	test("playing the match out normally deletes a pending cancel request's report", async () => {
		const setup = await setupMatch();

		await SQMatchRepository.requestCancelMatch({
			matchId: setup.match.id,
			requestedByUserId: setup.alphaMembers[0].id,
			reason: "Reason",
			nominatedUserIds: [setup.alphaMembers[0].id],
		});

		const confirmation = await playOutMatch(setup);
		expect(confirmation.status).toBe("MATCH_FINALIZED");

		expect(await fetchCancelReports(setup.match.id)).toHaveLength(0);
	});

	test("attributes the match to the season it was created in, not the one it is reported in", async () => {
		const reportingSeason = Seasons.currentOrPrevious()!;
		const matchSeason = Seasons.previous(reportingSeason.starts)!;

		const setup = await setupMatch({
			createdAt: matchSeason.ends.subtract({ hours: 1 }),
		});

		const confirmation = await playOutMatch(setup);
		expect(confirmation.status).toBe("MATCH_FINALIZED");

		const skills = await fetchSkills(setup.match.id);
		expect(skills).not.toHaveLength(0);
		expect(skills.map((skill) => skill.season)).toEqual(
			skills.map(() => matchSeason.nth),
		);

		const mapResultsOfSeason = (season: number) =>
			PlayerStatRepository.findMapResultsByUserId({
				userId: setup.alphaMembers[0].id,
				seasons: [season],
			});
		expect(await mapResultsOfSeason(matchSeason.nth)).not.toHaveLength(0);
		expect(await mapResultsOfSeason(reportingSeason.nth)).toHaveLength(0);

		const { enemies } = await PlayerStatRepository.findPlayerResultsByUserId({
			userId: setup.alphaMembers[0].id,
			season: matchSeason.nth,
		});
		expect(enemies).toHaveLength(setup.bravoMembers.length);
	});

	test("marks the chat room inactive only once the score is confirmed", async () => {
		const setup = await setupMatch();

		let reportedCount = 0;
		let result = await SQMatchRepository.reportMapWinner({
			match: (await SQMatchRepository.findById(setup.match.id))!,
			winnerId: setup.alphaGroupId,
			reportedByUserId: setup.alphaMembers[0].id,
			reportedCount,
		});
		while (result.status === "MAP_REPORTED") {
			reportedCount++;
			result = await SQMatchRepository.reportMapWinner({
				match: (await SQMatchRepository.findById(setup.match.id))!,
				winnerId: setup.alphaGroupId,
				reportedByUserId: setup.alphaMembers[0].id,
				reportedCount,
			});
		}
		expect(result.status).toBe("MATCH_REPORTED");
		expect((await fetchChatRoom(setup.match.chatRoomId!)).inactive).toBe(0);

		const confirmation = await SQMatchRepository.reportMapWinner({
			match: (await SQMatchRepository.findById(setup.match.id))!,
			winnerId: setup.alphaGroupId,
			reportedByUserId: setup.bravoMembers[0].id,
			reportedCount: reportedCount + 1,
		});
		expect(confirmation.status).toBe("MATCH_FINALIZED");

		expect((await fetchChatRoom(setup.match.chatRoomId!)).inactive).toBe(1);
	});

	// regression: the lock state must be read inside the finalizing transaction, or two
	// teammates confirming at once both finalize and apply rating/stat changes twice
	test("concurrent score confirmations finalize the match only once", async () => {
		const setup = await setupMatch();

		let reportedCount = 0;
		let result = await SQMatchRepository.reportMapWinner({
			match: (await SQMatchRepository.findById(setup.match.id))!,
			winnerId: setup.alphaGroupId,
			reportedByUserId: setup.alphaMembers[0].id,
			reportedCount,
		});
		while (result.status === "MAP_REPORTED") {
			reportedCount++;
			result = await SQMatchRepository.reportMapWinner({
				match: (await SQMatchRepository.findById(setup.match.id))!,
				winnerId: setup.alphaGroupId,
				reportedByUserId: setup.alphaMembers[0].id,
				reportedCount,
			});
		}
		expect(result.status).toBe("MATCH_REPORTED");

		const skillsBeforeConfirm = await fetchSkills(setup.match.id);

		const [first, second] = await Promise.all([
			SQMatchRepository.reportMapWinner({
				match: (await SQMatchRepository.findById(setup.match.id))!,
				winnerId: setup.alphaGroupId,
				reportedByUserId: setup.bravoMembers[0].id,
				reportedCount: reportedCount + 1,
			}),
			SQMatchRepository.reportMapWinner({
				match: (await SQMatchRepository.findById(setup.match.id))!,
				winnerId: setup.alphaGroupId,
				reportedByUserId: setup.bravoMembers[1].id,
				reportedCount: reportedCount + 1,
			}),
		]);

		const finalizedCount = [first, second].filter(
			(r) => r.status === "MATCH_FINALIZED",
		).length;
		expect(finalizedCount).toBe(1);

		const skillsAfterConfirm = await fetchSkills(setup.match.id);
		const skillsFromThisFinalization =
			skillsAfterConfirm.length - skillsBeforeConfirm.length;
		expect(skillsFromThisFinalization).toBe(FULL_GROUP_SIZE * 2 + 2);
	});
});

describe("reportMapWinner confirmation", () => {
	test("rejects as stale a map report from a page two reports behind the set-ending score", async () => {
		// alpha reported every map, bravo's page still shows the map before last in progress
		const setup = await setupMatch({ isReported: true });
		const reportedCount = await countReportedMaps(setup.match.id);

		const result = await SQMatchRepository.reportMapWinner({
			match: (await SQMatchRepository.findById(setup.match.id))!,
			winnerId: setup.alphaGroupId,
			reportedByUserId: setup.bravoMembers[0].id,
			reportedCount: reportedCount - 2,
		});

		expect(result.status).toBe("STALE");
		expect(
			(await SQMatchRepository.findById(setup.match.id))?.isLocked,
		).toBeFalsy();
	});

	test.each([
		{ why: "same winner", winner: "alpha", expected: "MATCH_FINALIZED" },
		{ why: "other winner", winner: "bravo", expected: "SCORE_DISAGREEMENT" },
	] as const)(
		"treats the other team reporting the deciding map at the same time as a confirmation ($why)",
		async ({ winner, expected }) => {
			const setup = await setupMatch({ isReported: true });

			const result = await SQMatchRepository.reportMapWinner({
				match: (await SQMatchRepository.findById(setup.match.id))!,
				winnerId: winner === "alpha" ? setup.alphaGroupId : setup.bravoGroupId,
				reportedByUserId: setup.bravoMembers[0].id,
				reportedCount: (await countReportedMaps(setup.match.id)) - 1,
			});

			expect(result.status).toBe(expected);
		},
	);

	test("rejects as stale a confirmation of a set-ending report undone and re-reported since", async () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		try {
			const setup = await setupMatch();

			const reportSweep = async () => {
				let reportedCount = 0;
				let result = await SQMatchRepository.reportMapWinner({
					match: (await SQMatchRepository.findById(setup.match.id))!,
					winnerId: setup.alphaGroupId,
					reportedByUserId: setup.alphaMembers[0].id,
					reportedCount,
				});
				while (result.status === "MAP_REPORTED") {
					reportedCount++;
					result = await SQMatchRepository.reportMapWinner({
						match: (await SQMatchRepository.findById(setup.match.id))!,
						winnerId: setup.alphaGroupId,
						reportedByUserId: setup.alphaMembers[0].id,
						reportedCount,
					});
				}
				expect(result.status).toBe("MATCH_REPORTED");

				return reportedCount + 1;
			};

			const decidingMapReportedAt = async () => {
				const maps = await fetchMapResults(setup.match.id);
				const decidingMap = maps.findLast((m) => m.winnerGroupId !== null);
				invariant(decidingMap?.reportedAt, "No deciding map reported");

				return decidingMap.reportedAt.epochMilliseconds;
			};

			const reportedCount = await reportSweep();
			const originalReportedAt = await decidingMapReportedAt();

			vi.setSystemTime(timeFromNow({ seconds: 5 }).epochMilliseconds);
			await SQMatchRepository.undoMatchReport({
				matchId: setup.match.id,
				requestedByUserId: setup.alphaMembers[0].id,
				isStaff: false,
			});
			await SQMatchRepository.reportMapWinner({
				match: (await SQMatchRepository.findById(setup.match.id))!,
				winnerId: setup.alphaGroupId,
				reportedByUserId: setup.alphaMembers[0].id,
				reportedCount: reportedCount - 1,
			});
			const replacementReportedAt = await decidingMapReportedAt();
			expect(replacementReportedAt).not.toBe(originalReportedAt);

			const staleConfirmation = await SQMatchRepository.reportMapWinner({
				match: (await SQMatchRepository.findById(setup.match.id))!,
				winnerId: setup.alphaGroupId,
				reportedByUserId: setup.bravoMembers[0].id,
				reportedCount,
				confirmingReportedAt: originalReportedAt,
			});
			expect(staleConfirmation.status).toBe("STALE");
			expect(
				(await SQMatchRepository.findById(setup.match.id))?.isLocked,
			).toBeFalsy();

			const confirmation = await SQMatchRepository.reportMapWinner({
				match: (await SQMatchRepository.findById(setup.match.id))!,
				winnerId: setup.alphaGroupId,
				reportedByUserId: setup.bravoMembers[0].id,
				reportedCount,
				confirmingReportedAt: replacementReportedAt,
			});
			expect(confirmation.status).toBe("MATCH_FINALIZED");
		} finally {
			vi.useRealTimers();
		}
	});
});

describe("undoMatchReport", () => {
	// intended: the group stays INACTIVE after an undo so it can't re-enter the
	// queue while the disagreement is unresolved; the teams keep playing and
	// staff resolve the match when available
	test("keeps the reporter's group INACTIVE after undoing a set-ending report", async () => {
		const setup = await setupMatch();

		let reportedCount = 0;
		let result = await SQMatchRepository.reportMapWinner({
			match: (await SQMatchRepository.findById(setup.match.id))!,
			winnerId: setup.alphaGroupId,
			reportedByUserId: setup.alphaMembers[0].id,
			reportedCount,
		});
		while (result.status === "MAP_REPORTED") {
			reportedCount++;
			result = await SQMatchRepository.reportMapWinner({
				match: (await SQMatchRepository.findById(setup.match.id))!,
				winnerId: setup.alphaGroupId,
				reportedByUserId: setup.alphaMembers[0].id,
				reportedCount,
			});
		}
		expect(result.status).toBe("MATCH_REPORTED");
		expect((await fetchGroup(setup.alphaGroupId))?.status).toBe("INACTIVE");

		const undoResult = await SQMatchRepository.undoMatchReport({
			matchId: setup.match.id,
			requestedByUserId: setup.alphaMembers[0].id,
		});
		expect(undoResult.status).toBe("SUCCESS");

		expect((await fetchGroup(setup.alphaGroupId))?.status).toBe("INACTIVE");
	});
});

describe("findTopCancelNominatedUsers", () => {
	test("ranks the season's nominated users by finalized cancels with their latest reason", async () => {
		const season = Seasons.currentOrPrevious()!;
		const matchDate = season.starts.add({ hours: 24 });

		const first = await setupMatch({ createdAt: matchDate });
		const mostNominatedId = first.bravoMembers[0].id;
		const onceNominatedId = first.bravoMembers[1].id;
		await cancelMatchViaBothTeams(first, {
			nominatedUserIds: [mostNominatedId],
		});

		const second = await SQMatchFactory.create(
			{
				alphaUserIds: first.alphaMembers.map((member) => member.id),
				bravoUserIds: first.bravoMembers.map((member) => member.id),
			},
			{ createdAt: matchDate },
		);
		await SQMatchRepository.requestCancelMatch({
			matchId: second.id,
			requestedByUserId: first.alphaMembers[0].id,
			reason: "Latest reason",
			nominatedUserIds: [mostNominatedId, onceNominatedId],
		});
		await SQMatchRepository.acceptCancelMatch({
			matchId: second.id,
			acceptedByUserId: first.bravoMembers[0].id,
			reason: "Accepter reason",
			nominatedUserIds: [],
		});

		// a pending cancel request doesn't count
		const pending = await setupMatch({ createdAt: matchDate });
		await SQMatchRepository.requestCancelMatch({
			matchId: pending.match.id,
			requestedByUserId: pending.alphaMembers[0].id,
			reason: "Pending reason",
			nominatedUserIds: [pending.bravoMembers[0].id],
		});

		const topUsers = await SQMatchRepository.findTopCancelNominatedUsers({
			season: season.nth,
			limit: 10,
		});

		expect(
			topUsers.map((user) => ({
				id: user.id,
				cancelCount: user.cancelCount,
				latestReason: user.latestReason,
				latestMatchId: user.latestMatchId,
			})),
		).toEqual([
			{
				id: mostNominatedId,
				cancelCount: 2,
				latestReason: "Latest reason",
				latestMatchId: second.id,
			},
			{
				id: onceNominatedId,
				cancelCount: 1,
				latestReason: "Latest reason",
				latestMatchId: second.id,
			},
		]);
	});
	test("leaves out matches of other seasons and ranks equal counts by the newer report", async () => {
		const season = Seasons.currentOrPrevious()!;
		const inSeason = season.starts.add({ hours: 24 });

		const olderInSeason = await setupMatch({ createdAt: inSeason });
		const [earlierNominatedId, laterNominatedId, otherSeasonOnlyId] =
			olderInSeason.bravoMembers.map((member) => member.id);
		const sameRosterMatch = (createdAt: Temporal.Instant) =>
			SQMatchFactory.create(
				{
					alphaUserIds: olderInSeason.alphaMembers.map((member) => member.id),
					bravoUserIds: olderInSeason.bravoMembers.map((member) => member.id),
				},
				{ createdAt },
			);

		await cancelMatchViaBothTeams(olderInSeason, {
			nominatedUserIds: [earlierNominatedId],
		});
		await cancelMatchViaBothTeams(
			{ ...olderInSeason, match: await sameRosterMatch(inSeason) },
			{ nominatedUserIds: [laterNominatedId] },
		);
		await cancelMatchViaBothTeams(
			{
				...olderInSeason,
				match: await sameRosterMatch(season.starts.subtract({ hours: 24 })),
			},
			{ nominatedUserIds: [earlierNominatedId, otherSeasonOnlyId] },
		);

		const topUsers = await SQMatchRepository.findTopCancelNominatedUsers({
			season: season.nth,
			limit: 10,
		});

		expect(
			topUsers.map((user) => ({ id: user.id, cancelCount: user.cancelCount })),
		).toEqual([
			{ id: laterNominatedId, cancelCount: 1 },
			{ id: earlierNominatedId, cancelCount: 1 },
		]);
	});
});

describe("findRecentFinalizedCancels", () => {
	test("lists finalized cancels newest first with both reports, leaving pending ones out", async () => {
		const older = await setupMatch();
		await cancelMatchViaBothTeams(older, {
			nominatedUserIds: [older.bravoMembers[0].id],
		});
		const newer = await setupMatch();
		await cancelMatchViaBothTeams(newer, {
			nominatedUserIds: [newer.bravoMembers[0].id],
		});
		const pending = await setupMatch();
		await SQMatchRepository.requestCancelMatch({
			matchId: pending.match.id,
			requestedByUserId: pending.alphaMembers[0].id,
			reason: "Pending reason",
			nominatedUserIds: [],
		});

		const cancels = await SQMatchRepository.findRecentFinalizedCancels({
			limit: 10,
		});

		expect(cancels.map((cancel) => cancel.id)).toEqual([
			newer.match.id,
			older.match.id,
		]);
		expect(cancels[0].cancelReports.map((report) => report.reason)).toEqual([
			"Requester reason",
			"Accepter reason",
		]);
		expect(cancels[0].cancelReports[0].nominatedPlayers[0].id).toBe(
			newer.bravoMembers[0].id,
		);
	});

	test("leaves out staff cancels, which have no reports", async () => {
		const teamCanceled = await setupMatch();
		await cancelMatchViaBothTeams(teamCanceled, { nominatedUserIds: [] });
		const staffCanceled = await setupMatch();
		await withUserId(staffCanceled.alphaMembers[0].id, () =>
			SQMatchRepository.staffCancelMatch(staffCanceled.match.id),
		);

		const cancels = await SQMatchRepository.findRecentFinalizedCancels({
			limit: 10,
		});

		expect(cancels.map((cancel) => cancel.id)).toEqual([teamCanceled.match.id]);
	});

	test("returns at most the given number of cancels", async () => {
		for (let i = 0; i < 2; i++) {
			const setup = await setupMatch();
			await cancelMatchViaBothTeams(setup, { nominatedUserIds: [] });
		}

		expect(
			await SQMatchRepository.findRecentFinalizedCancels({ limit: 1 }),
		).toHaveLength(1);
	});

	test("leaves out cancels finalized before the given time", async () => {
		const twoDaysAgo = timeAgo({ days: 2 });
		const old = await setupMatch();
		await cancelMatchViaBothTeams(old, { nominatedUserIds: [] });
		for (const report of await fetchCancelReports(old.match.id)) {
			await backdate("GroupMatchCancelReport", report.id, {
				createdAt: twoDaysAgo,
			});
		}
		const recent = await setupMatch();
		await cancelMatchViaBothTeams(recent, { nominatedUserIds: [] });

		const cancels = await SQMatchRepository.findRecentFinalizedCancels({
			since: Temporal.Now.instant().subtract({ hours: 24 }),
		});

		expect(cancels.map((cancel) => cancel.id)).toEqual([recent.match.id]);
	});

	test("keeps a cancel requested before the given time and accepted after it, with both reports", async () => {
		const setup = await setupMatch();
		await cancelMatchViaBothTeams(setup, {
			nominatedUserIds: [setup.bravoMembers[0].id],
		});
		const [requesterReport] = await fetchCancelReports(setup.match.id);
		await backdate("GroupMatchCancelReport", requesterReport.id, {
			createdAt: timeAgo({ days: 2 }),
		});

		const cancels = await SQMatchRepository.findRecentFinalizedCancels({
			since: Temporal.Now.instant().subtract({ hours: 24 }),
		});

		expect(cancels.map((cancel) => cancel.id)).toEqual([setup.match.id]);
		expect(
			cancels[0].cancelReports.map((report) =>
				report.nominatedPlayers.map((player) => player.id),
			),
		).toEqual([[setup.bravoMembers[0].id], [setup.bravoMembers[0].id]]);
	});
});

describe("findSeasonCanceledMatchesByUserId", () => {
	test("includes both teams' cancel reports with nominated players", async () => {
		const season = Seasons.currentOrPrevious()!;
		const matchDate = season.starts.add({ hours: 24 });

		const setup = await setupMatch({ createdAt: matchDate });
		await cancelMatchViaBothTeams(setup, {
			nominatedUserIds: [setup.bravoMembers[0].id],
		});

		const canceledMatches =
			await SQMatchRepository.findSeasonCanceledMatchesByUserId({
				userId: setup.alphaMembers[0].id,
				season: season.nth,
			});

		expect(canceledMatches).toHaveLength(1);
		expect(canceledMatches[0].id).toBe(setup.match.id);
		expect(canceledMatches[0].cancelReports).toHaveLength(2);
		const usernameOf = async (userId: number) => {
			const row = await db
				.selectFrom("User")
				.select("username")
				.where("id", "=", userId)
				.executeTakeFirstOrThrow();
			return row.username;
		};

		expect(canceledMatches[0].cancelReports[0].authorUsername).toBe(
			await usernameOf(setup.alphaMembers[0].id),
		);
		expect(canceledMatches[0].cancelReports[1].authorUsername).toBe(
			await usernameOf(setup.bravoMembers[0].id),
		);
		expect(canceledMatches[0].cancelReports[1].nominatedPlayers).toEqual([
			{
				id: setup.bravoMembers[0].id,
				username: await usernameOf(setup.bravoMembers[0].id),
			},
		]);
	});
});

const SEASON = 0;
const RANKED_MATCHES = 7;

const seasonUsers = UserFactory.pool();
const rosterUserIds = () => [1, 2, 3, 4].map((nth) => seasonUsers.id(nth));
/** The roster the actor gets when their team subs the 4th member out mid-tournament. */
const subbedRosterUserIds = () =>
	[1, 2, 3, 5].map((nth) => seasonUsers.id(nth));
const actorId = () => seasonUsers.id(1);

/**
 * Finalizes a tournament that moved the actor's rating to `ordinal` and each of
 * `rosters` to its `ordinal`, counting the given `matchesCount` of sets towards each.
 */
const finalizeTournament = async ({
	ordinal,
	matchesCount,
	playedAt,
	rosters = [],
}: {
	ordinal: number;
	matchesCount: number;
	/** When the actor's rating changed, defaults to now. */
	playedAt?: Temporal.Instant;
	rosters?: Array<{
		ordinal: number;
		matchesCount: number;
		/** Defaults to {@link rosterUserIds}. */
		userIds?: number[];
	}>;
}) => {
	const { id: tournamentId } = await TournamentFactory.create({
		authorId: actorId(),
	});
	const { id: tournamentTeamId } = await TournamentTeamFactory.create({
		tournamentId,
		memberUserIds: [actorId()],
	});

	const skills: TournamentSummary["skills"] = [
		{
			userId: actorId(),
			identifier: null,
			mu: ordinal,
			sigma: 0,
			matchesCount,
		},
		...rosters.map((roster) => ({
			userId: null,
			identifier: (roster.userIds ?? rosterUserIds()).join(
				"-",
			) as `${number}-${number}-${number}-${number}`,
			mu: roster.ordinal,
			sigma: 0,
			matchesCount: roster.matchesCount,
		})),
	];

	await TournamentRepository.finalize({
		tournamentId,
		season: SEASON,
		summary: {
			skills,
			seedingSkills: [],
			tournamentResults: [
				{
					userId: actorId(),
					placement: 1,
					participantCount: 1,
					tournamentTeamId,
					div: null,
				},
			],
			setResults: new Map([[actorId(), ["W"]]]),
		},
	});

	if (playedAt) {
		const actorSkill = await db
			.selectFrom("Skill")
			.select("id")
			.where("tournamentId", "=", tournamentId)
			.where("userId", "=", actorId())
			.executeTakeFirstOrThrow();
		await backdate("Skill", actorSkill.id, { createdAt: playedAt });
	}

	return tournamentId;
};

describe("findSeasonResultsByUserId", () => {
	beforeEach(async () => {
		await seasonUsers.create(5);
	});

	const latestResult = async () => {
		const rows = await SQMatchRepository.findSeasonResultsByUserId({
			userId: actorId(),
			season: SEASON,
			page: 1,
		});

		const result = rows[0];
		invariant(
			result?.type === "TOURNAMENT_RESULT",
			"expected a tournament result",
		);

		return result.tournamentResult;
	};

	test.each([
		{ source: "ALL", expectedCount: 1 },
		{ source: "TOURNAMENT", expectedCount: 1 },
		{ source: "SENDOUQ", expectedCount: 0 },
	] as const)(
		"includes a tournament result only for source $source",
		async ({ source, expectedCount }) => {
			await finalizeTournament({ ordinal: 1, matchesCount: 1 });

			const rows = await SQMatchRepository.findSeasonResultsByUserId({
				userId: actorId(),
				season: SEASON,
				page: 1,
				source,
			});
			const pagesCount = await SQMatchRepository.countSeasonResultPagesByUserId(
				{
					userId: actorId(),
					season: SEASON,
					source,
				},
			);

			expect(rows).toHaveLength(expectedCount);
			expect(pagesCount).toBe(expectedCount);
		},
	);

	test("leaves out the SP change while the rating is still being calculated", async () => {
		await finalizeTournament({ ordinal: 1, matchesCount: 1 });

		expect((await latestResult()).spDiff).toBeNull();
	});

	test("derives the SP change from the rating the tournament replaced", async () => {
		await finalizeTournament({ ordinal: 1, matchesCount: RANKED_MATCHES });
		await finalizeTournament({ ordinal: 3, matchesCount: 1 });

		// ordinal 1 -> 3, and an ordinal is worth 15SP
		expect((await latestResult()).spDiff).toBe(30);
	});

	test("leaves out the roster's SP until the roster is ranked", async () => {
		await finalizeTournament({
			ordinal: 1,
			matchesCount: RANKED_MATCHES,
			rosters: [{ ordinal: 1, matchesCount: 1 }],
		});

		expect((await latestResult()).teamSp).toBeNull();
	});

	test("shows the roster's SP without a change the tournament it becomes ranked", async () => {
		await finalizeTournament({
			ordinal: 1,
			matchesCount: RANKED_MATCHES,
			rosters: [{ ordinal: 2, matchesCount: RANKED_MATCHES }],
		});

		const result = await latestResult();
		expect(result.teamSp).toBe(1030);
		expect(result.teamSpDiff).toBeNull();
	});

	test("derives the roster's SP change once the roster is ranked", async () => {
		await finalizeTournament({
			ordinal: 1,
			matchesCount: RANKED_MATCHES,
			rosters: [{ ordinal: 2, matchesCount: RANKED_MATCHES }],
		});
		await finalizeTournament({
			ordinal: 1,
			matchesCount: 1,
			rosters: [{ ordinal: 4, matchesCount: 1 }],
		});

		const result = await latestResult();
		expect(result.teamSp).toBe(1060);
		expect(result.teamSpDiff).toBe(30);
	});

	test("picks the roster the user played the most sets of the tournament with", async () => {
		// both rosters ranked going in, so only the sets played this tournament decide
		await finalizeTournament({
			ordinal: 1,
			matchesCount: RANKED_MATCHES,
			rosters: [{ ordinal: 2, matchesCount: RANKED_MATCHES }],
		});
		await finalizeTournament({
			ordinal: 1,
			matchesCount: RANKED_MATCHES,
			rosters: [
				{
					userIds: subbedRosterUserIds(),
					ordinal: 4,
					matchesCount: RANKED_MATCHES,
				},
			],
		});

		await finalizeTournament({
			ordinal: 1,
			matchesCount: 3,
			rosters: [
				{ ordinal: 3, matchesCount: 3 },
				{ userIds: subbedRosterUserIds(), ordinal: 6, matchesCount: 1 },
			],
		});

		const result = await latestResult();
		expect(result.teamSp).toBe(1045);
		expect(result.teamSpDiff).toBe(15);
	});

	test("leaves out the roster's SP when the roster the most sets were played with is unranked", async () => {
		await finalizeTournament({
			ordinal: 1,
			matchesCount: RANKED_MATCHES,
			rosters: [
				{
					userIds: subbedRosterUserIds(),
					ordinal: 2,
					matchesCount: RANKED_MATCHES,
				},
			],
		});

		await finalizeTournament({
			ordinal: 1,
			matchesCount: RANKED_MATCHES - 2,
			rosters: [
				// brand new roster, so still unranked despite the majority of the sets
				{ ordinal: 3, matchesCount: RANKED_MATCHES - 2 },
				{ userIds: subbedRosterUserIds(), ordinal: 6, matchesCount: 1 },
			],
		});

		const result = await latestResult();
		expect(result.teamSp).toBeNull();
		expect(result.teamSpDiff).toBeNull();
	});
});

describe("findSeasonDaySummariesByUserId", () => {
	const dateOf = (day: number) =>
		Temporal.Instant.from("2026-01-01T12:00:00Z").add({ hours: 24 * day });
	const dayOf = (day: number) =>
		dateOf(day).toZonedDateTimeISO("UTC").toPlainDate().toString();

	beforeEach(async () => {
		await seasonUsers.create(5);
	});

	describe("tournaments", () => {
		beforeEach(async () => {
			// day 0 ranks the actor without an SP change, day 10 is +30SP and -15SP, day 20 is +30SP
			await finalizeTournament({
				ordinal: 1,
				matchesCount: RANKED_MATCHES,
				playedAt: dateOf(0),
			});
			await finalizeTournament({
				ordinal: 3,
				matchesCount: 1,
				playedAt: dateOf(10),
			});
			await finalizeTournament({
				ordinal: 2,
				matchesCount: 1,
				playedAt: dateOf(10),
			});
			await finalizeTournament({
				ordinal: 4,
				matchesCount: 1,
				playedAt: dateOf(20),
			});
		});

		test.each([
			{
				why: "the day's tournaments with their SP changes summed",
				days: [10],
				expected: [{ day: 10, tournamentsCount: 2, spDiff: 15 }],
			},
			{
				why: "each day on its own",
				days: [10, 20],
				expected: [
					{ day: 10, tournamentsCount: 2, spDiff: 15 },
					{ day: 20, tournamentsCount: 1, spDiff: 30 },
				],
			},
			{
				why: "no SP change for the day ranking the user",
				days: [0],
				expected: [{ day: 0, tournamentsCount: 1, spDiff: null }],
			},
			{ why: "nothing for a day without sets", days: [5], expected: [] },
		])("returns $why", async ({ days, expected }) => {
			const rows = await SQMatchRepository.findSeasonDaySummariesByUserId({
				userId: actorId(),
				season: SEASON,
				dates: days.map(dayOf),
			});

			expect(rows).toEqual(
				expected.map(({ day, ...summary }) => ({
					date: dayOf(day),
					setsCount: 0,
					setWins: 0,
					setLosses: 0,
					...summary,
				})),
			);
		});
	});

	test("counts the day's SendouQ sets won and lost", async () => {
		const players = await UserFactory.createMany(FULL_GROUP_SIZE * 2);
		const teamA = players.slice(0, FULL_GROUP_SIZE).map((user) => user.id);
		const teamB = players.slice(FULL_GROUP_SIZE).map((user) => user.id);

		// alpha always wins, so team A wins the first set and loses the second
		for (const [alphaUserIds, bravoUserIds, day] of [
			[teamA, teamB, 0],
			[teamB, teamA, 0],
			[teamA, teamB, 1],
		] as const) {
			await SQMatchFactory.create(
				{ alphaUserIds: [...alphaUserIds], bravoUserIds: [...bravoUserIds] },
				{ isConcluded: true, createdAt: dateOf(day) },
			);
		}

		const rows = await SQMatchRepository.findSeasonDaySummariesByUserId({
			userId: teamA[0],
			season: Seasons.currentOrPrevious()!.nth,
			dates: [dayOf(0)],
		});

		expect(rows).toEqual([
			{
				date: dayOf(0),
				setsCount: 2,
				setWins: 1,
				setLosses: 1,
				tournamentsCount: 0,
				spDiff: null,
			},
		]);
	});

	test("groups the sets by day in the given time zone", async () => {
		const players = await UserFactory.createMany(FULL_GROUP_SIZE * 2);
		const teamA = players.slice(0, FULL_GROUP_SIZE).map((user) => user.id);
		const teamB = players.slice(FULL_GROUP_SIZE).map((user) => user.id);

		// the second set is the next day in UTC but the same evening in Los Angeles
		for (const createdAt of [dateOf(0), dateOf(0).add({ hours: 17 })]) {
			await SQMatchFactory.create(
				{ alphaUserIds: teamA, bravoUserIds: teamB },
				{ isConcluded: true, createdAt },
			);
		}

		const rows = await SQMatchRepository.findSeasonDaySummariesByUserId({
			userId: teamA[0],
			season: Seasons.currentOrPrevious()!.nth,
			dates: [dayOf(0), dayOf(1)],
			timeZone: "America/Los_Angeles",
		});

		expect(rows).toEqual([
			{
				date: dayOf(0),
				setsCount: 2,
				setWins: 2,
				setLosses: 0,
				tournamentsCount: 0,
				spDiff: null,
			},
		]);
	});
});
