import { logger } from "~/utils/logger";
import { SENDOU_INK_BASE_URL, userPage } from "~/utils/urls";

const EMBED_FIELD_VALUE_MAX_LENGTH = 1000;

interface WebhookEmbed {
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

/** Fire-and-forget embed to the SendouQ canceled matches channel: never throws, skipped with a log line when `SQ_CANCEL_DISCORD_WEBHOOK_URL` is unset. */
export function sendSQCancelDiscordWebhook(embed: WebhookEmbed) {
	sendDiscordWebhook("SQ_CANCEL_DISCORD_WEBHOOK_URL", embed);
}

/** Embed to the site staff's helpdesk channel (the daily recap), fire-and-forget like {@link sendSQCancelDiscordWebhook}. */
export function sendHelpdeskDiscordWebhook(embed: WebhookEmbed) {
	sendDiscordWebhook("HELPDESK_DISCORD_WEBHOOK_URL", embed);
}

/** Embed to the site staff's channel for supporters' new helpdesk requests, fire-and-forget like {@link sendSQCancelDiscordWebhook}. */
export function sendHelpdeskSupporterDiscordWebhook(embed: WebhookEmbed) {
	sendDiscordWebhook("HELPDESK_SUPPORTER_DISCORD_WEBHOOK_URL", embed);
}

/**
 * Embed to a webhook a user set (e.g. an organization's helpdesk channel), fire-and-forget like
 * {@link sendSQCancelDiscordWebhook}. The URL must be validated as a Discord webhook link before it's stored.
 */
export function sendDiscordWebhookToUrl(
	webhookUrl: string,
	embed: WebhookEmbed,
) {
	postEmbed(webhookUrl, embed);
}

function sendDiscordWebhook(
	envVarName:
		| "SQ_CANCEL_DISCORD_WEBHOOK_URL"
		| "HELPDESK_DISCORD_WEBHOOK_URL"
		| "HELPDESK_SUPPORTER_DISCORD_WEBHOOK_URL",
	embed: WebhookEmbed,
) {
	const webhookUrl = process.env[envVarName];
	if (!webhookUrl) {
		logger.info(`${envVarName} not set, skipping Discord webhook`);
		return;
	}

	postEmbed(webhookUrl, embed);
}

function postEmbed(webhookUrl: string, embed: WebhookEmbed) {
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

/** Markdown link to the user's profile page. */
export function userPageLink(user: WebhookUser) {
	return `[${escapeMarkdown(user.username)}](${SENDOU_INK_BASE_URL}${userPage(user)})`;
}

/** Backslash-escapes Discord markdown so user text can't forge links or break formatting. */
export function escapeMarkdown(text: string) {
	return text.replace(/[\\`*_~|()[\]]/g, "\\$&");
}
