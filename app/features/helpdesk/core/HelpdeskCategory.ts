/**
 * The categories a helpdesk post is filed under. Each category belongs to a helpdesk (the site's or a
 * tournament's) and has its own request form: the fields the requester fills in on top of the message. The
 * fields are stored as they were submitted and read back as facts, labeled the way the form labeled them.
 */
import { getFormFieldMetadata } from "~/form/fields";
import type {
	HelpdeskCategory,
	HelpdeskOneClickAction,
	HelpdeskPostFields,
} from "../helpdesk-constants";
import { HELPDESK_REQUEST_SCHEMAS, type NewPost } from "../helpdesk-schemas";

/** Dynamic select fields whose value is an id, read back as the thing it refers to rather than as text. */
const ID_SELECT_FIELD_TYPES: Record<string, "USER" | "MATCH"> = {
	member: "USER",
	newCaptain: "USER",
	match: "MATCH",
};

/** A fact of a post, read from one of its category's fields. `label` is a translation key. */
export type HelpdeskPostFact =
	| { label: string; type: "TEXT"; value: string }
	| { label: string; type: "URL"; value: string }
	| { label: string; type: "OPTION"; labelKey: string }
	| { label: string; type: "USER"; userId: number }
	| { label: string; type: "MATCH"; matchId: number };

/** The request form of a category. */
export function schemaOf<T extends HelpdeskCategory>(
	category: T,
): (typeof HELPDESK_REQUEST_SCHEMAS)[T] {
	return HELPDESK_REQUEST_SCHEMAS[category];
}

/** Splits a submitted request form into what is stored in a post's own columns, its category specific fields and its images' data URLs. */
export function splitRequest(request: NewPost): {
	category: HelpdeskCategory;
	message: string | null;
	fields: HelpdeskPostFields;
	images: string[];
} {
	const { category, message, images, ...fields } = request;

	return { category, message, fields, images };
}

/** A post's category specific fields as facts, in the order its form shows them. Empty and unknown fields are left out. */
export function factsOf(
	category: HelpdeskCategory,
	fields: HelpdeskPostFields,
): HelpdeskPostFact[] {
	const result: HelpdeskPostFact[] = [];

	for (const [name, schema] of Object.entries(schemaOf(category).entries)) {
		const value = fields[name];
		const metadata = getFormFieldMetadata(schema);
		const label = metadata && "label" in metadata ? metadata.label : undefined;
		if (value === null || value === undefined || !metadata || !label) {
			continue;
		}

		const idSelectType =
			metadata.type === "select-dynamic" ? ID_SELECT_FIELD_TYPES[name] : null;
		if (metadata.type === "user-search" && typeof value === "number") {
			result.push({ label, type: "USER", userId: value });
		} else if (idSelectType === "USER") {
			result.push({ label, type: "USER", userId: Number(value) });
		} else if (idSelectType === "MATCH") {
			result.push({ label, type: "MATCH", matchId: Number(value) });
		} else if (metadata.type === "radio-group") {
			const item = metadata.items.find(
				(candidate) => candidate.value === value,
			);
			if (typeof item?.label !== "string") continue;
			result.push({ label, type: "OPTION", labelKey: item.label });
		} else if (
			metadata.type === "text-field" &&
			metadata.leftAddon?.startsWith("https://")
		) {
			result.push({
				label,
				type: "URL",
				value: `${metadata.leftAddon}${value}`,
			});
		} else if (metadata.type === "text-field" && metadata.validate === "url") {
			result.push({ label, type: "URL", value: String(value) });
		} else {
			result.push({ label, type: "TEXT", value: String(value) });
		}
	}

	return result;
}

/** Ids of the users a post's fields refer to, e.g. the old account of an account merge or the player to add to a team. */
export function userIdsOf(
	category: HelpdeskCategory,
	fields: HelpdeskPostFields,
): number[] {
	return factsOf(category, fields).flatMap((fact) =>
		fact.type === "USER" ? [fact.userId] : [],
	);
}

/** Ids of the matches a post's fields refer to, e.g. the disputed match of a score dispute. */
export function matchIdsOf(
	category: HelpdeskCategory,
	fields: HelpdeskPostFields,
): number[] {
	return factsOf(category, fields).flatMap((fact) =>
		fact.type === "MATCH" ? [fact.matchId] : [],
	);
}

/** What a handler can do for the requester of a post in one press, `null` when its category has no such action. */
export function oneClickActionOf(
	category: HelpdeskCategory,
	fields: HelpdeskPostFields,
): HelpdeskOneClickAction | null {
	switch (category) {
		case "REQUEST_ROLE": {
			if (fields.role === "ARTIST") return "GRANT_ARTIST";
			if (fields.role === "VIDEO_ADDER") return "GRANT_VIDEO_ADDER";
			return null;
		}
		case "CHANGE_FRIEND_CODE":
			return "UPDATE_FRIEND_CODE";
		case "LINK_X_RANK":
			return "LINK_PLAYER";
		case "ADD_PLAYER":
			return "ADD_PLAYER_TO_TEAM";
		case "REMOVE_PLAYER":
			return "REMOVE_PLAYER_FROM_TEAM";
		case "CHANGE_CAPTAIN":
			return "CHANGE_CAPTAIN";
		case "CHECK_IN_PROBLEM":
			return "CHECK_IN_TEAM";
		// merging deletes an account, so it is done on the admin page's tools
		case "MERGE_ACCOUNTS":
		case "BUG_REPORT":
		case "QUESTION":
		case "SCORE_DISPUTE":
		case "RULES_QUESTION":
		case "OTHER":
			return null;
	}
}
