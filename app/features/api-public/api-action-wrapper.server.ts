import { errorToastMessageOf } from "~/utils/toasts.server";

/**
 * Runs core code of the site's own mutations for API use, answering what they refuse as JSON with a 400: the message of
 * an error toast (`errorToast()` and its variants) or the `{ fieldErrors }` of a failed validation.
 */
export async function wrapActionForApi(
	runAction: () => Promise<unknown>,
): Promise<Response> {
	try {
		const response = await runAction();

		if (response && typeof response === "object" && "fieldErrors" in response) {
			return Response.json(
				{ error: "Validation failed", fieldErrors: response.fieldErrors },
				{ status: 400 },
			);
		}

		return response as Response;
	} catch (e) {
		const error = errorToastMessageOf(e);
		if (error === null) throw e;

		return Response.json({ error }, { status: 400 });
	}
}
