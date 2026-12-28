import { isPlainObject } from "remeda";
import * as v from "valibot";
import {
	instantToWallClock,
	localTimeZone,
	wallClockToInstant,
} from "~/utils/dates";
import type { AnySyncSchema } from "~/utils/schema";
import { getFormFieldMetadata } from "./fields";
import type { FormField, FormObjectSchema, FormTimeZone } from "./types";

export function infoMessageId(fieldId: string) {
	return `${fieldId}-info`;
}

/** Id of a field's label, for controls and groups that point at it with `aria-labelledby`. */
export function labelId(controlId: string) {
	return `${controlId}-label`;
}

/** Builds a field name (e.g. `members[0].userId`) from an issue path so server and client errors key fields identically. */
export function buildFieldPath(path: PropertyKey[]): string | null {
	if (path.length === 0) return null;

	return path
		.map((segment, index) => {
			if (typeof segment === "number") return `[${segment}]`;
			if (typeof segment === "symbol") return null;
			return index === 0 ? segment : `.${segment}`;
		})
		.filter((part) => part !== null)
		.join("");
}

/** Path of a valibot issue as plain keys, for {@link buildFieldPath}. */
export function issuePathKeys(issue: v.BaseIssue<unknown>): PropertyKey[] {
	return (issue.path ?? []).map((item) => (item as { key: PropertyKey }).key);
}

export function getNestedValue(
	obj: Record<string, unknown>,
	path: string,
): unknown {
	let current: unknown = obj;
	for (const key of parsePath(path)) {
		current = childValue(current, key);
	}
	return current;
}

export function childValue(parent: unknown, key: string | number): unknown {
	return parent === null || parent === undefined
		? undefined
		: (parent as Record<string | number, unknown>)[key];
}

export function parsePath(path: string): (string | number)[] {
	const parts: (string | number)[] = [];
	const regex = /([^.[[\]]+)|\[(\d+)\]/g;
	const matches = path.matchAll(regex);
	for (const match of matches) {
		if (match[1] !== undefined) {
			parts.push(match[1]);
		} else if (match[2] !== undefined) {
			parts.push(Number(match[2]));
		}
	}
	return parts;
}

export function setNestedValue(
	obj: Record<string, unknown>,
	path: string,
	value: unknown,
): Record<string, unknown> {
	return withValueAt(obj, parsePath(path), value) as Record<string, unknown>;
}

function withValueAt(
	parent: unknown,
	[key, ...rest]: (string | number)[],
	value: unknown,
): unknown {
	if (key === undefined) return parent;

	const newChild =
		rest.length === 0
			? value
			: withValueAt(childValue(parent, key) ?? {}, rest, value);
	if (typeof key === "number") {
		const copy = Array.isArray(parent) ? [...parent] : [];
		copy[key] = newChild;
		return copy;
	}

	return { ...(parent as Record<string, unknown>), [key]: newChild };
}

/** Default value of a `fieldset` field built from its sub-fields' `initialValue`s. `{}` for non-fieldset fields. */
export function fieldsetDefaults(
	fieldsetMeta: FormField,
): Record<string, unknown> {
	if (fieldsetMeta.type !== "fieldset") return {};

	const entries = fieldsetMeta.fields.entries as Record<string, AnySyncSchema>;
	const result: Record<string, unknown> = {};
	for (const [key, fieldSchema] of Object.entries(entries)) {
		const fieldMeta = getFormFieldMetadata(fieldSchema);
		if (fieldMeta) result[key] = fieldMeta.initialValue;
	}
	return result;
}

/**
 * Editing a leaf inside an array-of-fieldset item (e.g. `staff[0].userId`) creates the item on demand;
 * seeds it with its fieldset defaults (keeping existing values) so fallback-only defaults like a
 * required `select`'s first option aren't dropped and fail validation. Untouched items are never created.
 */
export function seedArrayItemDefaults(
	schema: FormObjectSchema,
	values: Record<string, unknown>,
	name: string,
): Record<string, unknown> {
	const lastBracket = name.lastIndexOf("]");
	// no enclosing array item, or the leaf is a primitive array element itself
	if (lastBracket === -1 || lastBracket === name.length - 1) return values;

	const itemPath = name.slice(0, lastBracket + 1);
	const itemSchema = getNestedSchema(schema, itemPath);
	if (!itemSchema) return values;

	const itemMeta = getFormFieldMetadata(itemSchema);
	if (itemMeta?.type !== "fieldset") return values;

	const existing = getNestedValue(values, itemPath) as
		| Record<string, unknown>
		| undefined;
	const merged = { ...fieldsetDefaults(itemMeta), ...(existing ?? {}) };
	return setNestedValue(values, itemPath, merged);
}

export function getNestedSchema(
	schema: FormObjectSchema,
	path: string,
): AnySyncSchema | undefined {
	const parts = parsePath(path);
	let current: AnySyncSchema = schema;

	for (const part of parts) {
		const unwrapped = unwrapSchema(current);

		if (typeof part === "number") {
			if (unwrapped.type === "array" && "item" in unwrapped) {
				current = (unwrapped as unknown as { item: AnySyncSchema }).item;
			} else {
				return undefined;
			}
		} else if ("entries" in unwrapped) {
			const nextSchema = (
				unwrapped as unknown as { entries: Record<string, AnySyncSchema> }
			).entries[part];
			if (!nextSchema) return undefined;
			current = nextSchema;
		} else {
			return undefined;
		}
	}

	return current;
}

/** Unwraps optional/nullable/nullish wrappers and pipes down to the schema carrying `entries`/`item`. */
function unwrapSchema(schema: AnySyncSchema): AnySyncSchema {
	if (
		(schema.type === "optional" ||
			schema.type === "nullable" ||
			schema.type === "nullish") &&
		"wrapped" in schema
	) {
		return unwrapSchema(
			(schema as unknown as { wrapped: AnySyncSchema }).wrapped,
		);
	}

	if ("pipe" in schema) {
		const pipeItems = (schema as unknown as { pipe: Array<{ kind: string }> })
			.pipe;
		const schemas = pipeItems.filter((item) => item.kind === "schema");
		const last = schemas[schemas.length - 1];
		if (last && last !== pipeItems[0]) {
			return unwrapSchema(last as unknown as AnySyncSchema);
		}
	}

	return schema;
}

export function errorMessageId(fieldId: string) {
	return `${fieldId}-error`;
}

export function validateField(
	schema: FormObjectSchema,
	name: string,
	value: unknown,
): string | undefined {
	const fieldSchema = getNestedSchema(schema, name);
	if (!fieldSchema) return undefined;

	const result = v.safeParse(fieldSchema, value);
	if (result.success) return undefined;

	// `array`/`fieldset` children render their own error slots, so nested issues belong to the child;
	// other composites (e.g. a custom tuple) render as one control and own their nested issues
	const fieldMeta = getFormFieldMetadata(fieldSchema);
	const childrenRenderOwnErrors =
		fieldMeta?.type === "array" || fieldMeta?.type === "fieldset";
	const issue = childrenRenderOwnErrors
		? result.issues.find((i) => !i.path || i.path.length === 0)
		: result.issues[0];
	if (!issue) return undefined;

	const valueIsEmpty = value === null || value === undefined || value === "";
	if (
		valueIsEmpty &&
		(issue.kind === "schema" ||
			issue.type === "min_length" ||
			issue.type === "min_value")
	) {
		return "forms:errors.required";
	}

	if (
		(issue.type === "min_length" || issue.type === "min_value") &&
		issue.requirement === 1
	) {
		return "forms:errors.required";
	}

	return issue.message;
}

/**
 * Accessibility attributes for a form control. Ids derive from the field `name` to match the
 * name-based `errorMessageId`/`infoMessageId`. The error id is also in `aria-describedby` since
 * screen reader support for `aria-errormessage` is inconsistent.
 */
export function ariaAttributes({
	name,
	error,
	bottomText,
	required,
}: {
	name?: string;
	error?: string;
	bottomText?: string;
	required?: boolean;
}) {
	const describedBy = name
		? [
				error ? errorMessageId(name) : undefined,
				bottomText ? infoMessageId(name) : undefined,
			]
				.filter((id) => id !== undefined)
				.join(" ")
		: "";

	return {
		"aria-invalid": error ? ("true" as const) : undefined,
		"aria-describedby": describedBy !== "" ? describedBy : undefined,
		"aria-errormessage": error && name ? errorMessageId(name) : undefined,
		"aria-required": required ? ("true" as const) : undefined,
	};
}

/**
 * A form given a `timeZone` (even one resolving to the browser's own) holds its `datetime` values as wall-clock
 * times (see `WALL_CLOCK_TIME_ZONE`): instants coming in (e.g. default values) become the wall clock they have in
 * the form's time zone, so changing the zone keeps the typed times. Without one they stay local time `Date`s.
 */
export function instantsToWallClocks(
	schema: FormObjectSchema,
	values: Record<string, unknown>,
	timeZone: FormTimeZone | undefined,
) {
	if (timeZone === undefined) return values;

	const zone = resolveFormTimeZone(timeZone, values) ?? localTimeZone();
	return mapDatetimeValues(schema.entries, values, (date) =>
		instantToWallClock(date, zone),
	);
}

/** Inverse of {@link instantsToWallClocks}, the instants the typed wall-clock times are in the form's time zone. */
export function wallClocksToInstants(
	schema: FormObjectSchema,
	values: Record<string, unknown>,
	timeZone: FormTimeZone | undefined,
) {
	if (timeZone === undefined) return values;

	const zone = resolveFormTimeZone(timeZone, values) ?? localTimeZone();
	return mapDatetimeValues(schema.entries, values, (date) =>
		wallClockToInstant(date, zone),
	);
}

function mapDatetimeValues(
	entries: v.ObjectEntries,
	values: Record<string, unknown>,
	convert: (date: Date) => Date,
): Record<string, unknown> {
	const result = { ...values };
	for (const [key, fieldSchema] of Object.entries(entries)) {
		if (!(key in values)) continue;

		result[key] = mapDatetimeValue(
			getFormFieldMetadata(fieldSchema as AnySyncSchema),
			values[key],
			convert,
		);
	}

	return result;
}

function mapDatetimeValue(
	formField: FormField | undefined,
	value: unknown,
	convert: (date: Date) => Date,
): unknown {
	if (formField?.type === "datetime") {
		return value instanceof Date ? convert(value) : value;
	}

	if (formField?.type === "fieldset" && isPlainObject(value)) {
		return mapDatetimeValues(formField.fields.entries, value, convert);
	}

	if (formField?.type === "array" && Array.isArray(value)) {
		const itemField = getFormFieldMetadata(formField.field);
		return value.map((item) => mapDatetimeValue(itemField, item, convert));
	}

	return value;
}

/** The zone the form's `datetime` fields are entered in, `null` for the browser's own. */
function resolveFormTimeZone(
	timeZone: FormTimeZone | undefined,
	values: Record<string, unknown>,
): string | null {
	const resolved = typeof timeZone === "function" ? timeZone(values) : timeZone;

	return resolved || null;
}
