/**
 * How a toast of the server (`errorToast()`, `successToast()` of `~/utils/remix.server`) reaches the browser: in a
 * mutation's answer, which `useMutation` shows, or in a short-lived cookie when a document redirect (log in, account
 * linking) leaves no answer to read. Only the browser reads the cookie, so no response depends on it.
 */

const FLASH_COOKIE_NAME = "flash_toast";
const FLASH_MAX_AGE_SECONDS = 60;
const VARIANTS = ["error", "success"] as const;

export interface ServerToast {
	message: string;
	variant: (typeof VARIANTS)[number];
}

export interface ToastAnswer {
	toast: ServerToast;
}

/** Whether a mutation answered with a toast. */
export function isToastAnswer(answer: unknown): answer is ToastAnswer {
	return typeof answer === "object" && answer !== null && "toast" in answer;
}

/** Whether a mutation answered with an error toast, having refused what it was called for. */
export function isErrorToastAnswer(answer: unknown): answer is ToastAnswer {
	return isToastAnswer(answer) && answer.toast.variant === "error";
}

/** Tells a user whose submission came from the previous build's client, which a page load then replaces. */
export const JUST_UPDATED_TOAST: ServerToast = {
	message: "sendou.ink was just updated. Please try again",
	variant: "error",
};

/** The cookie that has the next page load show the toast. */
export function flashToastCookie({ message, variant }: ServerToast) {
	return `${FLASH_COOKIE_NAME}=${variant}.${encodeURIComponent(message)}; Path=/; Max-Age=${FLASH_MAX_AGE_SECONDS}; SameSite=Lax`;
}

/**
 * The toast in a cookie header (or `document.cookie`), `null` without a readable one.
 * @internal
 */
export function flashToastFromCookies(cookies: string): ServerToast | null {
	const value = cookies
		.split("; ")
		.find((cookie) => cookie.startsWith(`${FLASH_COOKIE_NAME}=`))
		?.slice(FLASH_COOKIE_NAME.length + 1);
	if (!value) return null;

	const variant = VARIANTS.find((candidate) =>
		value.startsWith(`${candidate}.`),
	);
	if (!variant) return null;

	try {
		return {
			message: decodeURIComponent(value.slice(variant.length + 1)),
			variant,
		};
	} catch {
		return null;
	}
}

/** Leaves a toast for the next page load. Browser only. */
export function leaveFlashToast(toast: ServerToast) {
	// biome-ignore lint/suspicious/noDocumentCookie: the Cookie Store API is not available in every supported browser
	document.cookie = flashToastCookie(toast);
}

/** Reads the toast left for this page load and clears it. Browser only. */
export function takeFlashToast() {
	const toast = flashToastFromCookies(document.cookie);
	if (toast) {
		// biome-ignore lint/suspicious/noDocumentCookie: the Cookie Store API is not available in every supported browser
		document.cookie = `${FLASH_COOKIE_NAME}=; Path=/; Max-Age=0`;
	}

	return toast;
}
