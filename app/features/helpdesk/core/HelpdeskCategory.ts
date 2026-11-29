/**
 * The categories a helpdesk post is filed under. Each category belongs to a helpdesk (the site's or a
 * tournament's) and has its own request form: the fields the requester fills in on top of the message. The
 * fields are stored as they were submitted and read back as facts, labeled the way the form labeled them.
 */
import { getFormFieldMetadata } from "~/form/fields";
import type {
	HelpdeskCategory,
	HelpdeskPostFields,
} from "../helpdesk-constants";
import {
	HELPDESK_REQUEST_SCHEMAS,
	type NewSitePost,
} from "../helpdesk-schemas";

/** A fact of a post, read from one of its category's fields. `label` is a translation key. */
export type HelpdeskPostFact =
	| { label: string; type: "TEXT"; value: string }
	| { label: string; type: "URL"; value: string }
	| { label: string; type: "OPTION"; labelKey: string }
	| { label: string; type: "USER"; userId: number };

/** The request form of a category. */
export function schemaOf<T extends HelpdeskCategory>(
	category: T,
): (typeof HELPDESK_REQUEST_SCHEMAS)[T] {
	return HELPDESK_REQUEST_SCHEMAS[category];
}

/** Splits a submitted request form into what is stored in a post's own columns and its category specific fields. */
export function splitRequest(request: NewSitePost): {
	category: HelpdeskCategory;
	message: string | null;
	fields: HelpdeskPostFields;
} {
	const { category, message, ...fields } = request;

	return { category, message, fields };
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

		if (metadata.type === "user-search" && typeof value === "number") {
			result.push({ label, type: "USER", userId: value });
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

/** Ids of the users a post's fields refer to, e.g. the old account of an account merge. */
export function userIdsOf(
	category: HelpdeskCategory,
	fields: HelpdeskPostFields,
): number[] {
	return factsOf(category, fields).flatMap((fact) =>
		fact.type === "USER" ? [fact.userId] : [],
	);
}
