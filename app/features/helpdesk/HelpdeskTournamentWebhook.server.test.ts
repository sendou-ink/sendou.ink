import { beforeEach, describe, expect, test, vi } from "vitest";
import * as TournamentFactory from "~/db/seed/factories/TournamentFactory";
import * as TournamentOrganizationFactory from "~/db/seed/factories/TournamentOrganizationFactory";
import * as TournamentTeamFactory from "~/db/seed/factories/TournamentTeamFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import type { TournamentHelpdeskSettings } from "~/db/tables-json";
import { tournamentFromDB } from "~/features/tournament-bracket/core/Tournament.server";
import { sendDiscordWebhookToUrl } from "~/modules/discord-webhook.server";
import * as HelpdeskTournamentWebhook from "./HelpdeskTournamentWebhook.server";

vi.mock("~/modules/discord-webhook.server", async (importOriginal) => ({
	...(await importOriginal<
		typeof import("~/modules/discord-webhook.server")
	>()),
	sendDiscordWebhookToUrl: vi.fn(),
}));

const ORG_WEBHOOK_URL = "https://discord.com/api/webhooks/1/org";
const SERIES_WEBHOOK_URL = "https://discord.com/api/webhooks/2/series";
const HELPDESK_ON: TournamentHelpdeskSettings = {
	enabled: true,
	readBeforeAsking: null,
};

const users = UserFactory.pool();
// ADMIN_ID is 1 under NODE_ENV=test, so the first pool user is left out
const organizerId = () => users.id(2);
const requesterId = () => users.id(3);

let organizationId: number;

beforeEach(async () => {
	vi.mocked(sendDiscordWebhookToUrl).mockClear();
	await users.create(3);
	organizationId = (
		await TournamentOrganizationFactory.create(
			{ ownerId: organizerId() },
			{
				helpdeskWebhookUrl: ORG_WEBHOOK_URL,
				series: [
					{
						name: "PICNIC",
						description: null,
						showLeaderboard: false,
						helpdeskWebhookUrl: SERIES_WEBHOOK_URL,
					},
				],
			},
		)
	).id;
});

describe("HelpdeskTournamentWebhook.sendNewPost", () => {
	test("posts to the series' webhook, linking the post", async () => {
		const { tournament, teamId } = await createTournament({
			name: "PICNIC #3",
			helpdesk: HELPDESK_ON,
		});

		await sendNewPost(tournament, teamId);

		expect(sendDiscordWebhookToUrl).toHaveBeenCalledOnce();
		const [url, embed] = vi.mocked(sendDiscordWebhookToUrl).mock.calls[0];
		expect(url).toBe(SERIES_WEBHOOK_URL);
		expect(embed.title).toBe("New helpdesk request: Something else");
		expect(embed.url).toMatch(/\/helpdesk\/7$/);
		expect(embed.fields.map((field) => field.name)).toEqual([
			"Tournament",
			"Requested by",
			"Message",
		]);
	});

	test("posts to the organization's webhook outside a series", async () => {
		const { tournament, teamId } = await createTournament({
			name: "One-Off Cup",
			helpdesk: HELPDESK_ON,
		});

		await sendNewPost(tournament, teamId);

		expect(vi.mocked(sendDiscordWebhookToUrl).mock.calls[0][0]).toBe(
			ORG_WEBHOOK_URL,
		);
	});

	test("sends nothing while the helpdesk is off", async () => {
		const { tournament, teamId } = await createTournament({
			name: "PICNIC #3",
			helpdesk: { ...HELPDESK_ON, enabled: false },
		});

		await sendNewPost(tournament, teamId);

		expect(sendDiscordWebhookToUrl).not.toHaveBeenCalled();
	});

	test("sends nothing for a tournament without an organization", async () => {
		const { tournament, teamId } = await createTournament({
			name: "PICNIC #3",
			helpdesk: HELPDESK_ON,
			withoutOrganization: true,
		});

		await sendNewPost(tournament, teamId);

		expect(sendDiscordWebhookToUrl).not.toHaveBeenCalled();
	});
});

describe("HelpdeskTournamentWebhook.sendToRequest", () => {
	test("posts a TO request to the webhook, linking the match", async () => {
		const { tournament, teamId } = await createTournament({
			name: "PICNIC #3",
			helpdesk: HELPDESK_ON,
		});

		await HelpdeskTournamentWebhook.sendToRequest({
			tournament,
			matchId: 5,
			tournamentTeamId: teamId,
			requester: requester(),
		});

		const [url, embed] = vi.mocked(sendDiscordWebhookToUrl).mock.calls[0];
		expect(url).toBe(SERIES_WEBHOOK_URL);
		expect(embed.title).toBe("TO requested");
		expect(embed.url).toMatch(/\/matches\/5$/);
	});

	test("sends nothing while the helpdesk is off", async () => {
		const { tournament, teamId } = await createTournament({
			name: "PICNIC #3",
			helpdesk: { ...HELPDESK_ON, enabled: false },
		});

		await HelpdeskTournamentWebhook.sendToRequest({
			tournament,
			matchId: 5,
			tournamentTeamId: teamId,
			requester: requester(),
		});

		expect(sendDiscordWebhookToUrl).not.toHaveBeenCalled();
	});
});

async function createTournament({
	name,
	helpdesk,
	withoutOrganization = false,
}: {
	name: string;
	helpdesk: TournamentHelpdeskSettings;
	withoutOrganization?: boolean;
}) {
	const { id: tournamentId } = await TournamentFactory.create({
		authorId: organizerId(),
		name,
		organizationId: withoutOrganization ? null : organizationId,
		helpdesk,
	});
	const team = await TournamentTeamFactory.create({
		tournamentId,
		memberUserIds: [requesterId()],
	});

	return { tournament: await tournamentFromDB(tournamentId), teamId: team.id };
}

function sendNewPost(
	tournament: Awaited<ReturnType<typeof tournamentFromDB>>,
	teamId: number,
) {
	return HelpdeskTournamentWebhook.sendNewPost({
		tournament,
		post: {
			id: 7,
			category: "OTHER",
			message: "Our captain can't check in",
			tournamentTeamId: teamId,
		},
		requester: requester(),
	});
}

function requester() {
	return { id: requesterId(), username: "Rook", customUrl: null };
}
