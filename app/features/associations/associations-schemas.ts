import * as v from "valibot";
import { customField, textField } from "~/form/fields";
import { id } from "~/utils/schema";
import { ASSOCIATION } from "./associations-constants";

export const createNewAssociationSchema = v.object({
	name: textField({
		label: "labels.name",
		maxLength: ASSOCIATION.NAME_MAX_LENGTH,
	}),
});

const virtualAssociationIdentifierSchema = v.picklist(
	ASSOCIATION.VIRTUAL_IDENTIFIERS,
);

const associationIdentifierSchema = v.union([
	virtualAssociationIdentifierSchema,
	id,
	v.literal("PUBLIC"),
]);

/** Who sees the content at first, see `BaseVisibilityFormField`. */
export const baseVisibilityField = customField(
	{ initialValue: "PUBLIC" },
	associationIdentifierSchema,
);

/** `baseVisibilityField` with the option of content seen only through its share link, see `BaseVisibilityFormField`. */
export const baseVisibilityWithLinkOnlyField = customField(
	{ initialValue: "PUBLIC" },
	v.union([associationIdentifierSchema, v.literal("LINK_ONLY")]),
);

const notFoundAtSchema = v.nullish(v.instance(Temporal.Instant));

/** Who sees the content in addition from a later time on ("if not found by then"), see `NotFoundVisibilityFormField`. */
export const notFoundVisibilityField = customField(
	{ initialValue: { at: null, forAssociation: "PUBLIC" } },
	v.object({
		at: v.pipe(
			notFoundAtSchema,
			v.check((at) => {
				if (!at) return true;

				const yesterday = Temporal.Now.instant().subtract({ hours: 24 });
				return Temporal.Instant.compare(at, yesterday) >= 0;
			}, "forms:errors.dateInPast"),
		),
		forAssociation: associationIdentifierSchema,
	}),
);

/** `notFoundVisibilityField` for content being edited, its time may be long past as the audience can already be in effect. */
export const editedNotFoundVisibilityField = customField(
	{ initialValue: { at: null, forAssociation: "PUBLIC" } },
	v.object({
		at: notFoundAtSchema,
		forAssociation: associationIdentifierSchema,
	}),
);
