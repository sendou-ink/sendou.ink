import { logger } from "~/utils/logger";
import { SENDOU_INK_BASE_URL, userAdminPage, userPage } from "~/utils/urls";

const EMBED_FIELD_VALUE_MAX_LENGTH = 1000;

interface ModWebhookEmbed {
	title: string;
	/** Makes the title a link. */
	url?: string;
	/** The stripe on the embed's left edge, as `0xRRGGBB`. */
	color?: number;
	fields: Array<{ name: string; value: string }>;
}

export interface WebhookUser {
	id: number;
	username: string;
	customUrl: string | null;
}

/** Fire-and-forget embed to the mod channel: never throws, skipped with a log line when `MOD_DISCORD_WEBHOOK_URL` is unset. */
export function sendModDiscordWebhook(embed: ModWebhookEmbed) {
	sendDiscordWebhook("MOD_DISCORD_WEBHOOK_URL", embed);
}

/** Embed to the SendouQ canceled matches channel, fire-and-forget like {@link sendModDiscordWebhook}. */
export function sendSQCancelDiscordWebhook(embed: ModWebhookEmbed) {
	sendDiscordWebhook("SQ_CANCEL_DISCORD_WEBHOOK_URL", embed);
}

/** Embed to the site staff's helpdesk channel (the daily recap), fire-and-forget like {@link sendModDiscordWebhook}. */
export function sendHelpdeskDiscordWebhook(embed: ModWebhookEmbed) {
	sendDiscordWebhook("HELPDESK_DISCORD_WEBHOOK_URL", embed);
}

/** Embed to the site staff's channel for supporters' new helpdesk requests, fire-and-forget like {@link sendModDiscordWebhook}. */
export function sendHelpdeskSupporterDiscordWebhook(embed: ModWebhookEmbed) {
	sendDiscordWebhook("HELPDESK_SUPPORTER_DISCORD_WEBHOOK_URL", embed);
}

/**
 * Embed to a webhook a user set (e.g. an organization's helpdesk channel), fire-and-forget like
 * {@link sendModDiscordWebhook}. The URL must be validated as a Discord webhook link before it's stored.
 */
export function sendDiscordWebhookToUrl(
	webhookUrl: string,
	embed: ModWebhookEmbed,
) {
	postEmbed(webhookUrl, embed);
}

function sendDiscordWebhook(
	envVarName:
		| "MOD_DISCORD_WEBHOOK_URL"
		| "SQ_CANCEL_DISCORD_WEBHOOK_URL"
		| "HELPDESK_DISCORD_WEBHOOK_URL"
		| "HELPDESK_SUPPORTER_DISCORD_WEBHOOK_URL",
	embed: ModWebhookEmbed,
) {
	const webhookUrl = process.env[envVarName];
	if (!webhookUrl) {
		logger.info(`${envVarName} not set, skipping Discord webhook`);
		return;
	}

	postEmbed(webhookUrl, embed);
}

function postEmbed(webhookUrl: string, embed: ModWebhookEmbed) {
	const body = {
		embeds: [{ ...embed, timestamp: new Date().toISOString() }],
		allowed_mentions: { parse: [] },
	};

	fetch(webhookUrl, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(body),
	})
		.then((response) => {
			if (!response.ok) {
				logger.error(
					`Discord webhook responded with status ${response.status}`,
				);
			}
		})
		.catch((error) => {
			logger.error("Failed to send Discord webhook", error);
		});
}

/** Escapes then truncates user text to fit an embed field value without breaking its markdown. */
export function truncateEmbedValue(text: string) {
	const escaped = escapeMarkdown(text);
	if (escaped.length <= EMBED_FIELD_VALUE_MAX_LENGTH) return escaped;

	return `${escaped.slice(0, EMBED_FIELD_VALUE_MAX_LENGTH)}…`;
}

/** Markdown link to the user's admin tab (moderation actions & notes). */
export function userAdminPageLink(user: WebhookUser) {
	return `[${escapeMarkdown(user.username)}](${SENDOU_INK_BASE_URL}${userAdminPage(user)})`;
}

/** Markdown link to the user's profile page. */
export function userPageLink(user: WebhookUser) {
	return `[${escapeMarkdown(user.username)}](${SENDOU_INK_BASE_URL}${userPage(user)})`;
}

/** Backslash-escapes Discord markdown so user text can't forge links or break formatting. */
export function escapeMarkdown(text: string) {
	return text.replace(/[\\`*_~|()[\]]/g, "\\$&");
}
