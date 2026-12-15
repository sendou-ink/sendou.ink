/**
 * The site staff's daily helpdesk recap posted to Discord: how many requests are open and unassigned,
 * the oldest one, the ones escalated to Sendou, the ones where the requester wrote last, images
 * waiting for validation, how many users were reported and which SendouQ matches were canceled in
 * the last 24 hours. Posted also when nothing is waiting. Escalations notify nobody, this lists them.
 */
import { formatDistanceStrict } from "date-fns";
import * as R from "remeda";
import { escapeMarkdown } from "~/modules/discord-webhook.server";
import { databaseTimestampToDate } from "~/utils/dates";
import { SENDOU_INK_BASE_URL, sendouQMatchPage } from "~/utils/urls";
import type { HelpdeskCategory } from "../helpdesk-constants";
import { helpdeskPostPage } from "../helpdesk-urls";

/** How many posts a list names before summing up the rest. */
const LISTED_POSTS_MAX = 8;
/** Discord rejects the whole embed when a field value is over 1024 characters, this leaves room for the summing up line. */
const LIST_FIELD_VALUE_MAX_LENGTH = 1000;

export interface RecapPost {
	id: number;
	authorId: number;
	category: HelpdeskCategory;
	assignedUserId: number | null;
	isEscalated: boolean;
	/** databaseTimestamp */
	createdAt: number;
	/** The latest message a user wrote in the thread, `createdAt` a databaseTimestamp. */
	lastMessage: { authorUserId: number | null; createdAt: number } | null;
}

export interface RecapCanceledMatch {
	id: number;
	cancelReports: Array<{
		nominatedPlayers: Array<{ id: number; username: string }>;
	}>;
}

/**
 * The recap's Discord embed from the site helpdesk's unresolved posts (oldest first), the count of
 * images waiting for validation, the count of user reports and the SendouQ matches canceled in the
 * last 24 hours (with the players the teams nominated as the cause). `categoryName` names a
 * category in English.
 */
export function build({
	posts,
	unvalidatedImageCount,
	lastDayUserReportCount,
	lastDayCanceledMatches,
	now,
	categoryName,
}: {
	posts: RecapPost[];
	unvalidatedImageCount: number;
	lastDayUserReportCount: number;
	lastDayCanceledMatches: RecapCanceledMatch[];
	now: Date;
	categoryName: (category: HelpdeskCategory) => string;
}) {
	const unassignedCount = posts.filter(
		(post) => post.assignedUserId === null,
	).length;
	const oldest = posts.at(0);
	const escalated = posts.filter((post) => post.isEscalated);
	const requesterWroteLast = posts.flatMap((post) =>
		post.lastMessage && post.lastMessage.authorUserId === post.authorId
			? [{ post, wroteAt: post.lastMessage.createdAt }]
			: [],
	);

	const ageOf = (timestamp: number) =>
		formatDistanceStrict(databaseTimestampToDate(timestamp), now);
	const postLink = (post: RecapPost) =>
		`[${categoryName(post.category)} #${post.id}](${SENDOU_INK_BASE_URL}${helpdeskPostPage(post.id)})`;

	const fields: Array<{ name: string; value: string }> = [
		{
			name: "Open requests",
			value: `${posts.length} (${unassignedCount} unassigned)`,
		},
	];
	if (oldest) {
		fields.push({
			name: "Oldest open request",
			value: `${postLink(oldest)} · opened ${ageOf(oldest.createdAt)} ago`,
		});
	}
	const pushListField = (
		name: string,
		lines: string[],
		{ emptyValue }: { emptyValue?: string } = {},
	) => {
		if (lines.length === 0) {
			if (emptyValue !== undefined) fields.push({ name, value: emptyValue });
			return;
		}

		const listed: string[] = [];
		let length = 0;
		for (const line of lines.slice(0, LISTED_POSTS_MAX)) {
			if (length + line.length + 1 > LIST_FIELD_VALUE_MAX_LENGTH) break;
			listed.push(line);
			length += line.length + 1;
		}
		const restCount = lines.length - listed.length;
		if (restCount > 0) listed.push(`…and ${restCount} more`);

		fields.push({
			name: `${name} (${lines.length})`,
			value: listed.join("\n"),
		});
	};

	pushListField(
		"Escalated to Sendou",
		escalated.map(
			(post) => `${postLink(post)} · opened ${ageOf(post.createdAt)} ago`,
		),
	);
	pushListField(
		"Requester wrote last",
		requesterWroteLast.map(
			({ post, wroteAt }) => `${postLink(post)} · ${ageOf(wroteAt)} ago`,
		),
	);
	fields.push({
		name: "Images waiting for validation",
		value: String(unvalidatedImageCount),
	});
	fields.push({
		name: "User reports in the last 24h",
		value: String(lastDayUserReportCount),
	});
	pushListField(
		"SendouQ matches canceled in the last 24h",
		lastDayCanceledMatches.map(canceledMatchLine),
		{ emptyValue: "0" },
	);

	return { title: "Helpdesk daily recap", fields };
}

function canceledMatchLine(match: RecapCanceledMatch) {
	const nominatedUsernames = R.uniqueBy(
		match.cancelReports.flatMap((report) => report.nominatedPlayers),
		(player) => player.id,
	).map((player) => escapeMarkdown(player.username));

	return `[#${match.id}](${SENDOU_INK_BASE_URL}${sendouQMatchPage(match.id)}) · ${
		nominatedUsernames.length > 0
			? `nominated: ${nominatedUsernames.join(", ")}`
			: "nobody nominated"
	}`;
}
