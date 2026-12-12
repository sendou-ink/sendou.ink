/**
 * Discord messages to a tournament's organizers about its helpdesk: every new post and every TO
 * request, sent to the webhook of the tournament's series or organization (see `core/HelpdeskWebhook.ts`).
 * Nothing is sent while the tournament's helpdesk is off or when no webhook is set.
 */
import type { Tournament } from "~/features/tournament-bracket/core/Tournament";
import * as TournamentOrganizationRepository from "~/features/tournament-organization/TournamentOrganizationRepository.server";
import {
	sendDiscordWebhookToUrl,
	truncateEmbedValue,
	userPageLink,
	type WebhookUser,
} from "~/modules/discord-webhook.server";
import { getFixedTForLanguage } from "~/modules/i18n/i18next.server";
import { SENDOU_INK_BASE_URL, tournamentMatchPage } from "~/utils/urls";
import * as HelpdeskWebhook from "./core/HelpdeskWebhook";
import * as TournamentHelpdesk from "./core/TournamentHelpdesk";
import type { HelpdeskCategory } from "./helpdesk-constants";
import { tournamentHelpdeskPostPage } from "./helpdesk-urls";

/** Tells the organizers a helpdesk post was filed. */
export async function sendNewPost({
	tournament,
	post,
	requester,
}: {
	tournament: Tournament;
	post: {
		id: number;
		category: HelpdeskCategory;
		message: string | null;
		tournamentTeamId: number | null;
	};
	requester: WebhookUser;
}) {
	const webhookUrl = await webhookUrlOf(tournament);
	if (!webhookUrl) return;

	const t = await getFixedTForLanguage("en-US", ["helpdesk"]);
	const teamName = post.tournamentTeamId
		? tournament.teamById(post.tournamentTeamId)?.name
		: null;

	sendDiscordWebhookToUrl(webhookUrl, {
		title: `New helpdesk request: ${t(`helpdesk:categories.${post.category}.name`)}`,
		url: `${SENDOU_INK_BASE_URL}${tournamentHelpdeskPostPage(tournament.ctx.id, post.id)}`,
		fields: [
			tournamentField(tournament),
			{ name: "Requested by", value: requesterValue(requester, teamName) },
			...(post.message
				? [{ name: "Message", value: truncateEmbedValue(post.message) }]
				: []),
		],
	});
}

/** Tells the organizers a team asked for a TO in a match. */
export async function sendToRequest({
	tournament,
	matchId,
	tournamentTeamId,
	requester,
}: {
	tournament: Tournament;
	matchId: number;
	tournamentTeamId: number;
	requester: WebhookUser;
}) {
	const webhookUrl = await webhookUrlOf(tournament);
	if (!webhookUrl) return;

	const teamName = tournament.teamById(tournamentTeamId)?.name ?? null;
	const opponentName = TournamentHelpdesk.teamMatchesOf(
		tournament,
		tournamentTeamId,
	).find((match) => match.matchId === matchId)?.opponentName;
	const { bracketName, roundName } = tournament.matchContextNamesById(matchId);

	sendDiscordWebhookToUrl(webhookUrl, {
		title: "TO requested",
		url: `${SENDOU_INK_BASE_URL}${tournamentMatchPage({ tournamentId: tournament.ctx.id, matchId })}`,
		fields: [
			tournamentField(tournament),
			{
				name: "Match",
				value: truncateEmbedValue(
					[
						[bracketName, roundName].filter(Boolean).join(" · "),
						teamName && opponentName ? `${teamName} vs ${opponentName}` : null,
					]
						.filter(Boolean)
						.join("\n") || `#${matchId}`,
				),
			},
			{ name: "Requested by", value: requesterValue(requester, teamName) },
		],
	});
}

async function webhookUrlOf(tournament: Tournament) {
	if (!TournamentHelpdesk.settingsOf(tournament.ctx.settings).enabled) {
		return null;
	}
	if (!tournament.ctx.organization) return null;

	const organization =
		await TournamentOrganizationRepository.findHelpdeskWebhookUrlsById(
			tournament.ctx.organization.id,
		);
	if (!organization) return null;

	return HelpdeskWebhook.urlForEvent({
		eventName: tournament.ctx.name,
		organization,
	});
}

function tournamentField(tournament: Tournament) {
	return { name: "Tournament", value: truncateEmbedValue(tournament.ctx.name) };
}

function requesterValue(requester: WebhookUser, teamName?: string | null) {
	return teamName
		? `${userPageLink(requester)} (${truncateEmbedValue(teamName)})`
		: userPageLink(requester);
}
