import type * as v from "valibot";
import { requireUser } from "~/features/auth/core/user.server";
import { imageFieldValueToImgId } from "~/features/img-upload/image-field.server";
import { badRequest } from "~/utils/http-errors.server";
import type { AnySchema } from "~/utils/schema";
import { formRegistry } from "./fields";
import type { ImageFieldValue } from "./image-field";
import { buildFieldPath, issuePathKeys } from "./utils";

/** Fits a couple of `image()` fields (~3M base64 chars each) plus the rest; forms needing more (e.g. art) pass `maxBodyBytes`. */
export const DEFAULT_MAX_BODY_BYTES = 8 * 1024 * 1024;

/** Errors keyed by field name (e.g. `members[0].userId`), first error per field. */
export function fieldErrorsFromIssues(
	issues: v.BaseIssue<unknown>[],
): Record<string, string> {
	const fieldErrors: Record<string, string> = {};
	for (const issue of issues) {
		const path = buildFieldPath(issuePathKeys(issue));
		if (path && !fieldErrors[path]) {
			fieldErrors[path] = issue.message;
		}
	}

	return fieldErrors;
}

/** Image field values collapse to their stored id; everything else passes through. */
export type ResolvedImages<T> = T extends unknown
	? { [K in keyof T]: T[K] extends ImageFieldValue ? number | null : T[K] }
	: never;

/**
 * Every `image()` field of the parsed `data` resolved to the image id for the FK column via
 * {@link imageFieldValueToImgId} (uploading new, keeping unchanged, clearing removed). The schema may be an
 * object or a union of objects.
 *
 * A kept (`EXISTING`) image must be the user's own upload unless `isCurrentImgId` says the edited
 * entity already holds it; forms that only ever keep the user's own images can leave it out.
 *
 * `autoValidate` overrides what the fields say, for a form whose images need approval only in some cases.
 */
export async function resolveImageFields<T extends AnySchema>({
	schema,
	data,
	isCurrentImgId,
	autoValidate: autoValidateOverride,
}: {
	schema: T;
	data: v.InferOutput<T>;
	autoValidate?: boolean;
	isCurrentImgId?: (imgId: number) => boolean | Promise<boolean>;
}): Promise<ResolvedImages<v.InferOutput<T>>> {
	const user = requireUser();
	const resolved = { ...(data as Record<string, unknown>) };

	for (const { key, autoValidate, withSmallCopy } of imageFields(schema)) {
		if (key in resolved) {
			resolved[key] = await imageFieldValueToImgId({
				value: resolved[key] as ImageFieldValue,
				user,
				autoValidate: autoValidateOverride ?? autoValidate,
				withSmallCopy,
				isCurrentImgId,
			});
		}
	}

	return resolved as ResolvedImages<v.InferOutput<T>>;
}

function imageFields(
	schema: AnySchema,
): Array<{ key: string; autoValidate: boolean; withSmallCopy: boolean }> {
	const objects =
		schema.type === "union" || schema.type === "variant"
			? ((schema as unknown as { options: AnySchema[] }).options.filter(
					(option) => option.type === "object",
				) as unknown as Array<{ entries: Record<string, AnySchema> }>)
			: schema.type === "object"
				? [schema as unknown as { entries: Record<string, AnySchema> }]
				: [];

	const fields = new Map<
		string,
		{ autoValidate: boolean; withSmallCopy: boolean }
	>();
	for (const object of objects) {
		for (const [key, fieldSchema] of Object.entries(object.entries)) {
			const meta = formRegistry.get(fieldSchema);
			if (meta?.type === "image") {
				fields.set(key, {
					autoValidate: meta.autoValidate ?? false,
					withSmallCopy: meta.withSmallCopy ?? false,
				});
			}
		}
	}

	return [...fields].map(([key, flags]) => ({ key, ...flags }));
}

/**
 * Body → plain object, refusing over `maxBytes` (see {@link readBodyWithin}). Form data by `Content-Type`, anything
 * else is read as JSON (`fetch` sends a string body as `text/plain`) and an empty body as an empty object.
 */
export async function requestBodyToObject(
	request: Request,
	maxBytes: number,
): Promise<unknown> {
	const body = await readBodyWithin(request, maxBytes);

	const contentType = request.headers.get("Content-Type");
	if (contentType?.includes("form")) {
		const buffered = new Response(body, {
			headers: { "Content-Type": contentType },
		});
		return formDataToObject(await buffered.formData());
	}

	const text = await body.text();
	if (!text) return {};

	try {
		return JSON.parse(text);
	} catch {
		badRequest();
	}
}

/**
 * The request's body, refused with a 413 over `maxBytes`: up front by its `Content-Length`, and by the running total
 * for a chunked body, which names none.
 */
export async function readBodyWithin(request: Request, maxBytes: number) {
	if (Number(request.headers.get("Content-Length")) > maxBytes) {
		throw payloadTooLarge();
	}

	const chunks: Uint8Array<ArrayBuffer>[] = [];
	let bytesRead = 0;
	for await (const chunk of request.body ?? []) {
		bytesRead += chunk.byteLength;
		if (bytesRead > maxBytes) throw payloadTooLarge();

		chunks.push(chunk);
	}

	return new Blob(chunks);
}

function payloadTooLarge() {
	return new Response(null, { status: 413 });
}

function formDataToObject(formData: FormData) {
	const result: Record<string, string | string[]> = {};

	for (const [key, value] of formData.entries()) {
		const newValue = String(value);
		const existingValue = result[key];

		if (Array.isArray(existingValue)) {
			existingValue.push(newValue);
		} else if (typeof existingValue === "string") {
			result[key] = [existingValue, newValue];
		} else {
			result[key] = newValue;
		}
	}

	return result;
}
