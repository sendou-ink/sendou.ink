/**
 * Mentions in chat messages, sent as `<mention-…>` tokens holding the user's id. The chat box turns a
 * picked or typed `@name` into the token; whatever `@name` text is left is matched to users on send.
 */
import * as R from "remeda";

const MENTION_TOKEN_REGEX = /<mention-(\d+)>/g;
const MAX_MENTION_SUGGESTIONS = 6;
const WORD_CHARACTER_REGEX = /[\p{L}\p{N}_]/u;
const MENTION_QUERY_REGEX = /(?:^|[^\p{L}\p{N}_])@([^\s@]*)$/u;

type MessagePart =
	| { type: "text"; text: string }
	| { type: "mention"; userId: number };

/** The token a mention of the user is sent as. */
export function token(userId: number) {
	return `<mention-${userId}>`;
}

export function split(contents: string): MessagePart[] {
	const parts: MessagePart[] = [];
	let lastIndex = 0;

	for (const match of contents.matchAll(MENTION_TOKEN_REGEX)) {
		if (match.index > lastIndex) {
			parts.push({
				type: "text",
				text: contents.slice(lastIndex, match.index),
			});
		}
		parts.push({ type: "mention", userId: Number(match[1]) });
		lastIndex = match.index + match[0].length;
	}

	if (lastIndex < contents.length) {
		parts.push({ type: "text", text: contents.slice(lastIndex) });
	}

	return parts;
}

export function mentionedUserIds(contents: string) {
	return R.unique(
		Array.from(contents.matchAll(MENTION_TOKEN_REGEX), (match) =>
			Number(match[1]),
		),
	);
}

export function mentionsUser(contents: string, userId: number) {
	return contents.includes(token(userId));
}

export function visibleLength(contents: string) {
	return contents.replace(MENTION_TOKEN_REGEX, "@").length;
}

export function encode(
	text: string,
	users: Array<{ id: number; username: string }>,
) {
	const longestNameFirst = byLongestName(users);

	let result = "";
	let index = 0;
	while (index < text.length) {
		const atIndex = text.indexOf("@", index);
		if (atIndex === -1) break;

		result += text.slice(index, atIndex);
		const user = isWordCharacter(text[atIndex - 1])
			? undefined
			: longestNameFirst.find((candidate) =>
					namedAt(text, atIndex + 1, candidate.username),
				);

		if (user) {
			result += token(user.id);
			index = atIndex + 1 + user.username.length;
		} else {
			result += "@";
			index = atIndex + 1;
		}
	}

	return result + text.slice(index);
}

/**
 * The mention the character just typed before the caret has closed: `@name` of a user followed by a
 * character that can't continue a name, with where it starts, so the chat box can turn it into a mention
 * right away. Left open while the name could still grow into another user's (`@Ana` with "Ana Banana" around).
 */
export function completedAt(
	text: string,
	caret: number,
	users: Array<{ id: number; username: string }>,
) {
	const closingCharacter = text[caret - 1];
	if (closingCharacter === undefined || isWordCharacter(closingCharacter)) {
		return null;
	}

	const typed = text.slice(0, caret - 1);
	const user = byLongestName(users).find((candidate) => {
		const atIndex = typed.length - candidate.username.length - 1;
		return (
			atIndex >= 0 &&
			typed[atIndex] === "@" &&
			!isWordCharacter(typed[atIndex - 1]) &&
			namedAt(typed, atIndex + 1, candidate.username)
		);
	});
	if (!user) return null;

	const start = typed.length - user.username.length - 1;
	const typedName = text.slice(start + 1, caret).toLowerCase();
	const couldGrow = users.some((candidate) =>
		candidate.username.toLowerCase().startsWith(typedName),
	);
	if (couldGrow) return null;

	return { start, userId: user.id };
}

export function activeQuery(text: string, caret: number) {
	const match = MENTION_QUERY_REGEX.exec(text.slice(0, caret));
	if (!match) return null;

	return { query: match[1], start: caret - match[1].length - 1 };
}

export function suggestions<T extends { username: string }>(
	users: T[],
	query: string,
) {
	const normalizedQuery = query.toLowerCase();
	const matching = users.filter((user) =>
		user.username.toLowerCase().includes(normalizedQuery),
	);
	const [startingWith, containing] = R.partition(matching, (user) =>
		user.username.toLowerCase().startsWith(normalizedQuery),
	);

	return [...startingWith, ...containing].slice(0, MAX_MENTION_SUGGESTIONS);
}

function byLongestName<T extends { username: string }>(users: T[]) {
	return users.toSorted((a, b) => b.username.length - a.username.length);
}

function namedAt(text: string, index: number, username: string) {
	const end = index + username.length;
	return (
		username.length > 0 &&
		text.slice(index, end).toLowerCase() === username.toLowerCase() &&
		!isWordCharacter(text[end])
	);
}

function isWordCharacter(character: string | undefined) {
	return character !== undefined && WORD_CHARACTER_REGEX.test(character);
}
