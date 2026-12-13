import type { Page } from "@playwright/test";
import { helpdeskPostPage } from "~/features/helpdesk/helpdesk-urls";
import { invariant } from "~/utils/invariant";
import { navigate } from "../../helpers/playwright";
import { HelpdeskPostDetail } from "./helpdesk-post-detail";

/** `/helpdesk/:id`, which a tournament post's link redirects to `/to/:id/helpdesk/:hid`. */
export class HelpdeskPostPage {
	private readonly page: Page;
	readonly detail;

	constructor(page: Page) {
		this.page = page;
		this.detail = new HelpdeskPostDetail(page);
	}

	async goto(postId: number) {
		await navigate({ page: this.page, url: helpdeskPostPage(postId) });
	}

	/** The id of the post open, read off the URL (e.g. right after filing it). */
	postId() {
		const id = new URL(this.page.url()).pathname.match(/helpdesk\/(\d+)$/)?.[1];
		invariant(id, `Not on a helpdesk post page: ${this.page.url()}`);

		return Number(id);
	}
}
