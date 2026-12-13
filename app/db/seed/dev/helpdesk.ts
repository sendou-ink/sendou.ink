import { subDays, subHours, subMinutes } from "date-fns";
import { INBOX_RESOLVED_PAGE_SIZE } from "~/features/helpdesk/HelpdeskRepository.server";
import { tournamentFromDB } from "~/features/tournament-bracket/core/Tournament.server";
import { invariant } from "~/utils/invariant";
import * as ChatMessageFactory from "../factories/ChatMessageFactory";
import * as HelpdeskPostFactory from "../factories/HelpdeskPostFactory";
import * as TournamentMatchToRequestFactory from "../factories/TournamentMatchToRequestFactory";
import type { SeededTournaments } from "./tournaments";
import type { SeededUsers } from "./users";

const RESOLVED_ARCHIVE_SIZE = INBOX_RESOLVED_PAGE_SIZE * 2 + 10;
const RESOLVED_ARCHIVE_CATEGORIES = [
	"QUESTION",
	"OTHER",
	"BUG_REPORT",
] as const;

/**
 * The site helpdesk with a post in every status (N-ZAP, a supporter, has one open and one resolved) and an
 * archive of resolved posts that spans several inbox pages, and Paddling Pool's helpdesk: posts by N-ZAP's
 * team and an outsider, and a TO requested on N-ZAP's match.
 */
export async function seedHelpdesk({
	users,
	tournaments,
}: {
	users: SeededUsers;
	tournaments: SeededTournaments;
}) {
	await seedSitePosts(users);
	await seedResolvedSiteArchive(users);
	await seedTournamentHelpdesk({
		users,
		tournamentId: tournaments.paddlingPool.id,
	});
}

async function seedSitePosts(users: SeededUsers) {
	const [artistHopeful, bugReporter, friendCodeChanger, xRankLinker, asker] =
		users.showcaseIds.filter(
			(id) => !users.artistIds.includes(id) && id !== users.nzapId,
		);

	await HelpdeskPostFactory.create(
		{
			authorId: artistHopeful,
			category: "REQUEST_ROLE",
			fields: { role: "ARTIST", workUrl: "https://x.com/kiriko_art" },
			message:
				"I draw Splatoon fan art and would like to post it on my profile.",
		},
		{ createdAt: subHours(new Date(), 26) },
	);

	const bugReport = await HelpdeskPostFactory.create(
		{
			authorId: bugReporter,
			category: "BUG_REPORT",
			fields: { pageUrl: "https://sendou.ink/builds" },
			message:
				"Filtering builds by an ability shows nothing. I expected the builds with that ability.",
		},
		{ createdAt: subHours(new Date(), 5) },
	);
	await ChatMessageFactory.create({
		roomId: bugReport.chatRoomId,
		authorUserId: bugReporter,
		contents: "It happens on my phone too.",
	});

	await HelpdeskPostFactory.create(
		{
			authorId: users.nzapId,
			category: "QUESTION",
			fields: {},
			message: "How do I show my pronouns on my user card?",
		},
		{ createdAt: subMinutes(new Date(), 45) },
	);

	await HelpdeskPostFactory.create(
		{
			authorId: asker,
			category: "OTHER",
			fields: {},
			message: "Someone keeps making accounts to dodge their ban.",
		},
		{ createdAt: subHours(new Date(), 3), escalated: true },
	);

	const friendCodeChange = await HelpdeskPostFactory.create(
		{
			authorId: friendCodeChanger,
			category: "CHANGE_FRIEND_CODE",
			fields: { friendCode: "4321-8765-2109" },
			message: "I moved to a new Switch.",
		},
		{ createdAt: subHours(new Date(), 8), assignedUserId: users.staffId },
	);
	await ChatMessageFactory.create({
		roomId: friendCodeChange.chatRoomId,
		authorUserId: users.staffId,
		contents: "Is your old Switch still in use by someone else?",
	});
	await ChatMessageFactory.create({
		roomId: friendCodeChange.chatRoomId,
		authorUserId: friendCodeChanger,
		contents: "No, I sold it.",
	});

	await HelpdeskPostFactory.create(
		{
			authorId: xRankLinker,
			category: "LINK_X_RANK",
			fields: { playerId: "2" },
			message: null,
		},
		{
			createdAt: subDays(new Date(), 4),
			resolved: {
				outcome: "RESOLVED",
				resolvedByUserId: users.adminId,
				at: subDays(new Date(), 3),
			},
		},
	);

	await HelpdeskPostFactory.create(
		{
			authorId: users.nzapId,
			category: "QUESTION",
			fields: {},
			message: "Where can I find the SendouQ rules?",
		},
		{
			createdAt: subDays(new Date(), 2),
			resolved: { outcome: "CANCELED", at: subDays(new Date(), 2) },
		},
	);
}

async function seedResolvedSiteArchive(users: SeededUsers) {
	for (let index = 0; index < RESOLVED_ARCHIVE_SIZE; index++) {
		const category =
			RESOLVED_ARCHIVE_CATEGORIES[index % RESOLVED_ARCHIVE_CATEGORIES.length];
		const resolvedAt = subHours(subDays(new Date(), 5 + index), index % 24);

		await HelpdeskPostFactory.create(
			{
				authorId: users.crowdIds[index % users.crowdIds.length],
				category,
				fields:
					category === "BUG_REPORT"
						? { pageUrl: "https://sendou.ink/builds" }
						: {},
			},
			{
				createdAt: subHours(resolvedAt, 1 + (index % 12)),
				resolved:
					index % 5 === 4
						? { outcome: "CANCELED", at: resolvedAt }
						: {
								outcome: "RESOLVED",
								resolvedByUserId:
									index % 2 === 0 ? users.adminId : users.staffId,
								at: resolvedAt,
							},
			},
		);
	}
}

async function seedTournamentHelpdesk({
	users,
	tournamentId,
}: {
	users: SeededUsers;
	tournamentId: number;
}) {
	const tournament = await tournamentFromDB(tournamentId);
	const nzapTeam = tournament.teamMemberOfByUser({ id: users.nzapId });
	invariant(nzapTeam, "N-ZAP is not on a Paddling Pool team");
	const teammateId = nzapTeam.memberUserIds.find(
		(userId) => userId !== users.nzapId,
	);
	invariant(teammateId, "N-ZAP has no teammates");

	const registeredUserIds = new Set(
		tournament.ctx.teams.flatMap((team) => team.memberUserIds),
	);
	const [sub, outsider] = users.crowdIds.filter(
		(id) => !registeredUserIds.has(id),
	);

	await HelpdeskPostFactory.create(
		{
			authorId: users.nzapId,
			tournamentId,
			tournamentTeamId: nzapTeam.id,
			category: "ADD_PLAYER",
			fields: { player: sub },
			message: "Our 4th is stuck in traffic, they are subbing.",
		},
		{ createdAt: subMinutes(new Date(), 6) },
	);

	await HelpdeskPostFactory.create(
		{
			authorId: outsider,
			tournamentId,
			tournamentTeamId: null,
			category: "RULES_QUESTION",
			message: "Are weapon swaps allowed after a lobby restart?",
		},
		{ createdAt: subMinutes(new Date(), 18), assignedUserId: users.adminId },
	);

	await HelpdeskPostFactory.create(
		{
			authorId: teammateId,
			tournamentId,
			tournamentTeamId: nzapTeam.id,
			category: "CHECK_IN_PROBLEM",
			fields: {},
			message: "The check-in button does nothing for me.",
		},
		{
			createdAt: subMinutes(new Date(), 50),
			resolved: { outcome: "RESOLVED", resolvedByUserId: users.adminId },
		},
	);

	const nzapMatch = tournament
		.bracketByIdx(0)
		?.data.match.find(
			(match) =>
				!match.winnerSide &&
				typeof match.opponent1?.id === "number" &&
				typeof match.opponent2?.id === "number" &&
				[match.opponent1.id, match.opponent2.id].includes(nzapTeam.id),
		);
	invariant(nzapMatch, "N-ZAP's team has no match going");

	await TournamentMatchToRequestFactory.create(
		{
			matchId: nzapMatch.id,
			tournamentTeamId: nzapTeam.id,
			requestedByUserId: users.nzapId,
		},
		{ createdAt: subMinutes(new Date(), 3) },
	);
}
