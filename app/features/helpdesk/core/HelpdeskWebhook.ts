/**
 * The Discord webhook a tournament's helpdesk messages (new posts, TO requests) go to. An organization
 * sets one per series and one organization-wide: a tournament uses its series' webhook, else the
 * organization's, else none. Only Discord webhook links are accepted, so the server never posts elsewhere.
 */
import * as Series from "~/features/tournament-organization/core/Series";

const DISCORD_WEBHOOK_URL_REGEX =
	/^https:\/\/discord\.com\/api\/webhooks\/\d+\/[\w-]+$/;

/** Whether the value is a Discord webhook link (`https://discord.com/api/webhooks/<id>/<token>`). */
export function isValidUrl(value: string) {
	return DISCORD_WEBHOOK_URL_REGEX.test(value);
}

/** The webhook of the event: its series' one, else the organization's, else `null`. */
export function urlForEvent({
	eventName,
	organization,
}: {
	eventName: string;
	organization: {
		helpdeskWebhookUrl: string | null;
		series: Array<{
			substringMatches: string[];
			helpdeskWebhookUrl: string | null;
		}>;
	};
}) {
	const series = Series.findByEventName({
		series: organization.series,
		eventName,
	});

	return series?.helpdeskWebhookUrl ?? organization.helpdeskWebhookUrl ?? null;
}
