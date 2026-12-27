import type { BrowserContext, Page } from "@playwright/test";

const MAX_ATTEMPTS = 3;
const MAX_CONNECTION_RESET_RETRIES = 2;

export function retryConnectionResets(context: BrowserContext) {
	const request = context.request;
	const fetch = request.fetch.bind(request);

	// get, post and the rest all go through fetch
	request.fetch = (urlOrRequest, options) =>
		fetch(urlOrRequest, {
			maxRetries: MAX_CONNECTION_RESET_RETRIES,
			...options,
		});
}

export async function postRetryingTransientFailures(
	page: Page,
	url: string,
	options?: Parameters<Page["request"]["post"]>[1],
) {
	for (let attempt = 1; ; attempt++) {
		try {
			return await page.request.post(url, { timeout: 7_500, ...options });
		} catch (error) {
			if (attempt === MAX_ATTEMPTS) throw error;
		}
	}
}
