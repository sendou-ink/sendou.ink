import { expect, impersonate, test } from "./helpers/playwright";
import { HelpdeskInboxPage } from "./pages/helpdesk/helpdesk-inbox-page";
import { HelpdeskPostPage } from "./pages/helpdesk/helpdesk-post-page";
import { NewHelpdeskPostPage } from "./pages/helpdesk/new-helpdesk-post-page";

/**
 * Users ask site staff for help with a post on `/helpdesk`; staff answer from the inbox on `/admin`.
 * A handler's first reply in the post's thread assigns it to them, and a resolved post's thread takes
 * no more messages. Staff can add someone else to a post's thread, who then reads and replies in it.
 */
test.describe("Helpdesk", () => {
	test("a user's question is answered and resolved by staff", async ({
		page,
		factories,
	}) => {
		const requester = await factories.UserFactory.create({
			defaultName: "Kiriko",
		});
		const question = "How do I change the language of the site?";
		const answer = "Open the settings from the gear in the bottom left";

		await impersonate(page, requester.id);
		const newPost = new NewHelpdeskPostPage(page);
		await newPost.goto();
		await newPost.pickCategory("Question");
		await newPost.questionForm.fill("message", question);
		await newPost.send();

		const postPage = new HelpdeskPostPage(page);
		await expect(postPage.detail.locators.status).toHaveText(
			"Waiting for staff",
		);
		const postId = postPage.postId();

		await impersonate(page);
		const inbox = new HelpdeskInboxPage(page);
		await inbox.goto();
		await inbox.openPost("Kiriko");
		await expect(inbox.detail.locators.assignee).toHaveText("Unassigned");

		// the first reply of a handler makes the request theirs
		await inbox.detail.reply(answer);
		await expect(inbox.detail.locators.assignee).toContainText("you");

		await inbox.detail.resolve();
		await expect(inbox.locators.emptyOpenText).toBeVisible();

		await impersonate(page, requester.id);
		await postPage.goto(postId);
		await expect(postPage.detail.locators.status).toHaveText("Resolved");
		await expect(postPage.detail.message(answer)).toBeVisible();
		await expect(postPage.detail.locators.resolvedNote).toBeVisible();
	});

	test("staff add someone to a request, who can then reply in it", async ({
		page,
		factories,
	}) => {
		const requester = await factories.UserFactory.create({
			defaultName: "Kiriko",
		});
		const voucher = await factories.UserFactory.create({
			defaultName: "Lumi",
		});
		const post = await factories.HelpdeskPostFactory.create({
			authorId: requester.id,
			category: "MERGE_ACCOUNTS",
			fields: { oldUser: voucher.id },
		});

		await impersonate(page);
		const postPage = new HelpdeskPostPage(page);
		await postPage.goto(post.id);
		await postPage.detail.addParticipant("Lumi");
		await expect(postPage.detail.locators.addedUsers).toContainText("Lumi");
		await expect(
			postPage.detail.message("Lumi was added to the request"),
		).toBeVisible();

		await impersonate(page, voucher.id);
		await postPage.goto(post.id);
		await postPage.detail.reply("Yes, the old account is mine");
	});
});
