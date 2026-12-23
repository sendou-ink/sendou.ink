/**
 * Supporters' site helpdesk requests are handled first, so the site staff hear about each new one right
 * away in a Discord channel of their own. Other requests wait for the daily recap.
 */
import * as UserRepository from "~/features/user-page/UserRepository.server";
import {
	sendHelpdeskSupporterDiscordWebhook,
	truncateEmbedValue,
	userPageLink,
	type WebhookUser,
} from "~/modules/discord-webhook.server";
import { getFixedTForLanguage } from "~/modules/i18n/i18next.server";
import { SENDOU_INK_BASE_URL } from "~/utils/urls";
import * as HelpdeskCategory from "./core/HelpdeskCategory";
import type {
	HelpdeskCategory as HelpdeskCategoryName,
	HelpdeskPostFields,
} from "./helpdesk-constants";
import { helpdeskPostPage } from "./helpdesk-urls";

/** Discord's fuchsia, the color of its own supporter perks. */
const SUPPORTER_EMBED_COLOR = 0xeb459e;

/** Tells the site staff a supporter filed a request. */
export async function sendNewPost({
	post,
	requester,
}: {
	post: {
		id: number;
		category: HelpdeskCategoryName;
		message: string | null;
		fields: HelpdeskPostFields;
		imageCount: number;
	};
	requester: WebhookUser;
}) {
	const t = await getFixedTForLanguage("en-US", ["helpdesk", "forms"]);
	const facts = HelpdeskCategory.factsOf(post.category, post.fields);
	const users = await UserRepository.findAllByIds(
		HelpdeskCategory.userIdsOf(post.category, post.fields),
	);

	const factValue = (fact: HelpdeskCategory.HelpdeskPostFact) => {
		switch (fact.type) {
			case "USER": {
				const user = users.find((candidate) => candidate.id === fact.userId);
				return user ? userPageLink(user) : `#${fact.userId}`;
			}
			case "OPTION":
				return t(fact.labelKey as never);
			case "URL":
				return URL.canParse(fact.value)
					? `<${new URL(fact.value).href}>`
					: truncateEmbedValue(fact.value);
			case "TEXT":
				return truncateEmbedValue(fact.value);
		}
	};

	sendHelpdeskSupporterDiscordWebhook({
		title: `Supporter priority request: ${t(`helpdesk:categories.${post.category}.name`)}`,
		url: `${SENDOU_INK_BASE_URL}${helpdeskPostPage(post.id)}`,
		color: SUPPORTER_EMBED_COLOR,
		fields: [
			{ name: "Requested by", value: userPageLink(requester) },
			...facts.map((fact) => ({
				name: t(fact.label as never),
				value: factValue(fact),
			})),
			...(post.message
				? [{ name: "Message", value: truncateEmbedValue(post.message) }]
				: []),
			...(post.imageCount > 0
				? [{ name: "Images", value: `${post.imageCount} attached` }]
				: []),
		],
	});
}
