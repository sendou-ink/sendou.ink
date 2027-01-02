import { NZAP_TEST_ID } from "~/db/seed/constants";
import { timeAgo } from "~/utils/dates";
import { invariant } from "~/utils/invariant";
import { sendouQMatchPage } from "~/utils/urls";
import {
	chatHistoryStatus,
	fetchChatRooms,
	fetchSentCustomImageIds,
	holdEventStream,
	postChatMessageStatus,
	slowMessageSends,
} from "./helpers/chat";
import { TEST_IMAGE_PATH } from "./helpers/fixtures";
import {
	expect,
	expectIsHydrated,
	holdScripts,
	impersonate,
	MOBILE_VIEWPORT,
	runRoutine,
	TABLET_VIEWPORT,
	test,
} from "./helpers/playwright";
import { createSendouQMatch } from "./helpers/sendouq";
import { createInProgressMatch } from "./helpers/tournament";
import { FrontPage } from "./pages/front-page/front-page";
import { ChatSidebar } from "./pages/layout/chat-sidebar";
import { ErrorPage } from "./pages/layout/error-page";
import { MobileNav } from "./pages/layout/mobile-nav";
import { SideNav } from "./pages/layout/side-nav";
import { SendouQLookingPage } from "./pages/sendouq/sendouq-looking-page";
import { SendouQMatchPage } from "./pages/sendouq/sendouq-match-page";
import { SettingsPage } from "./pages/settings/settings-page";
import { TournamentBracketsPage } from "./pages/tournament/tournament-brackets-page";
import { TournamentMatchPage } from "./pages/tournament/tournament-match-page";

test.describe("Chat", () => {
	test("Send and receive: a message crosses between two participants live", async ({
		page,
		secondUser,
		factories,
	}) => {
		const { match, alpha, bravo } = await createSendouQMatch(factories);

		await impersonate(page, alpha[0].id);
		await new SendouQMatchPage(page).goto(match.id);

		const other = await secondUser(bravo[0].id);
		await new SendouQMatchPage(other.page).goto(match.id);

		const alphaChat = new ChatSidebar(page);
		const bravoChat = new ChatSidebar(other.page);

		await alphaChat.chat().send("gg");

		await expect(bravoChat.chat().message("gg")).toBeVisible();
		// the optimistic row was reconciled with the persisted one
		await expect(alphaChat.chat().locators.pendingMessages).toHaveCount(0);

		await bravoChat.chat().send("gg wp");

		await expect(alphaChat.chat().message("gg wp")).toBeVisible();
	});

	test("Custom sticker: a supporter sends their own, another user can't send it", async ({
		page,
		secondUser,
		factories,
	}) => {
		const { match, alpha, bravo } = await createSendouQMatch(factories);
		await factories.UserFactory.grant(alpha[0].id, { patronTier: 2 });
		await factories.UserFactory.grant(bravo[0].id, { patronTier: 2 });

		await impersonate(page, alpha[0].id);
		const settings = new SettingsPage(page);
		await settings.goto("chat");
		await settings.uploadSticker({
			filePath: TEST_IMAGE_PATH,
			name: "Splatted",
		});
		await expect(settings.locators.customStickers).toHaveCount(1);

		await new SendouQMatchPage(page).goto(match.id);
		const other = await secondUser(bravo[0].id);
		// with reduced motion a sticker shows as a still copy instead
		await other.page.emulateMedia({ reducedMotion: "no-preference" });
		await new SendouQMatchPage(other.page).goto(match.id);

		await new ChatSidebar(page).chat().sendSticker("Splatted");

		await expect(
			new ChatSidebar(other.page).chat().sticker("Splatted"),
		).toBeVisible();

		const {
			stickerIds: [stickerId],
		} = await fetchSentCustomImageIds(page, match.chatRoomId!);
		expect(
			await postChatMessageStatus(other.page, {
				roomId: match.chatRoomId!,
				contents: `<sticker-${stickerId}>`,
			}),
		).toBe(400);
	});

	test("Custom emote: a supporter sends their own, another user can't send it", async ({
		page,
		secondUser,
		factories,
	}) => {
		const { match, alpha, bravo } = await createSendouQMatch(factories);
		await factories.UserFactory.grant(alpha[0].id, { patronTier: 2 });
		await factories.UserFactory.grant(bravo[0].id, { patronTier: 2 });

		await impersonate(page, alpha[0].id);
		const settings = new SettingsPage(page);
		await settings.goto("chat");
		await settings.uploadEmote({
			filePath: TEST_IMAGE_PATH,
			name: "splatted",
		});
		await expect(settings.locators.customEmotes).toHaveCount(1);

		await new SendouQMatchPage(page).goto(match.id);
		const other = await secondUser(bravo[0].id);
		await new SendouQMatchPage(other.page).goto(match.id);

		await new ChatSidebar(page).chat().sendEmote("splatted", "got em");

		const otherChat = new ChatSidebar(other.page).chat();
		await expect(otherChat.emote("splatted")).toBeVisible();
		await expect(otherChat.message("got em")).toBeVisible();

		const {
			emoteIds: [emoteId],
		} = await fetchSentCustomImageIds(page, match.chatRoomId!);
		expect(
			await postChatMessageStatus(other.page, {
				roomId: match.chatRoomId!,
				contents: `hi <emote-${emoteId}>`,
			}),
		).toBe(400);
	});

	test("Sends still in flight when the next one is fired all land", async ({
		page,
		factories,
	}) => {
		const { match, alpha } = await createSendouQMatch(factories);

		await impersonate(page, alpha[0].id);
		await new SendouQMatchPage(page).goto(match.id);
		// long enough that every send below is still unacknowledged when the next fires
		await slowMessageSends(page, 1000);

		const chat = new ChatSidebar(page).chat();
		const sent = ["msg-one", "msg-two", "msg-three"];

		for (const contents of sent) {
			await chat.send(contents);
		}

		await expect(chat.locators.pendingMessages).toHaveCount(0);
		await expect(chat.locators.messages).toHaveCount(sent.length);
		for (const contents of sent) {
			await expect(chat.message(contents)).toBeVisible();
		}
		await expect(new ErrorPage(page).locators.root).toHaveCount(0);

		// the list still takes a send, rather than being wedged by the earlier ones
		await chat.send("msg-four");

		await expect(chat.message("msg-four")).toBeVisible();
	});

	test("A message sent before the event stream connected still arrives", async ({
		page,
		secondUser,
		factories,
	}) => {
		const { match, alpha, bravo } = await createSendouQMatch(factories);

		await impersonate(page, alpha[0].id);
		// the page loads with its chat open but nothing listening behind it
		const stream = await holdEventStream(page);
		await new SendouQMatchPage(page).goto(match.id);

		const chat = new ChatSidebar(page).chat();
		// the composer being disabled is the page telling us it has no stream
		await expect(chat.locators.composer).toBeDisabled();

		const other = await secondUser(bravo[0].id);
		await new SendouQMatchPage(other.page).goto(match.id);
		const theirChat = new ChatSidebar(other.page).chat();

		await theirChat.send("sent before you connected");
		await expect(theirChat.locators.pendingMessages).toHaveCount(0);

		await expect(chat.message("sent before you connected")).toHaveCount(0);

		await stream.release();

		await expect(chat.locators.composer).toBeEnabled();
		// the gap the stream left behind is caught up on, after a jitter of up to 3 seconds
		await expect(chat.message("sent before you connected")).toBeVisible({
			timeout: 10_000,
		});

		// and it keeps delivering live from there on
		await theirChat.send("sent after you connected");

		await expect(chat.message("sent after you connected")).toBeVisible();
	});

	test("Split view: a participant gets the match and their own group chat, never the opponent's", async ({
		page,
		factories,
	}) => {
		const { match, alpha } = await createSendouQMatch(factories);

		await impersonate(page, alpha[0].id);
		await new SendouQMatchPage(page).goto(match.id);

		const chat = new ChatSidebar(page);

		// the route opens its rooms itself, as tabs while the view is too short to stack them
		await expect(chat.locators.splitPanels).toHaveCount(2);
		await expect(chat.locators.roomTabs).toHaveText(["Match", "Group"]);

		await chat.selectRoomTab("Group");
		await chat.chat().send("only for my group");

		await expect(chat.chat().message("only for my group")).toBeVisible();

		await chat.selectRoomTab("Match");

		await expect(chat.chat().message("only for my group")).toHaveCount(0);

		// given the height, they stack: match on top, group below
		await page.setViewportSize({ width: 1280, height: 1200 });

		await expect(chat.locators.roomTabs).toHaveCount(0);
		await expect(chat.locators.splitPanelHeaders).toHaveText([
			"Match",
			"Group",
		]);
		await expect(chat.chat(1).message("only for my group")).toBeVisible();
		await expect(chat.chat(0).message("only for my group")).toHaveCount(0);

		await chat.backToRoomList();

		// the two rooms the route opened are one combined row, and there is no third
		await expect(chat.locators.roomRows).toHaveCount(1);
		await expect(chat.locators.roomRows).toContainText("Match · Group");
	});

	test("Unread badge: counts messages arriving while the sidebar is closed and clears on open", async ({
		page,
		secondUser,
		factories,
	}) => {
		const { match, alpha, bravo } = await createSendouQMatch(factories);
		const matchRoom = `Match #${match.id}`;

		await impersonate(page, alpha[0].id);
		await new SendouQMatchPage(page).goto(match.id);

		const other = await secondUser(bravo[0].id);
		// away from the match page, so nothing opens the room for them
		await new FrontPage(other.page).goto();

		const alphaChat = new ChatSidebar(page);
		const bravoChat = new ChatSidebar(other.page);

		await alphaChat.chat().send("one");
		await expect(alphaChat.chat().message("one")).toBeVisible();
		await alphaChat.chat().send("two");

		await expect(bravoChat.locators.toggleUnreadBadge).toHaveText("2");

		await bravoChat.open();

		await expect(bravoChat.roomRowUnreadBadge(matchRoom)).toHaveText("2");

		await bravoChat.openRoom(matchRoom);

		await expect(bravoChat.chat().message("two")).toBeVisible();

		await bravoChat.backToRoomList();

		await expect(bravoChat.roomRow(matchRoom)).toBeVisible();
		await expect(bravoChat.roomRowUnreadBadge(matchRoom)).toHaveCount(0);
	});

	test("Read state follows the user, not the device they read on", async ({
		page,
		secondUser,
		factories,
	}) => {
		const { match, alpha, bravo } = await createSendouQMatch(factories);
		const matchRoom = `Match #${match.id}`;

		await impersonate(page, alpha[0].id);
		await new SendouQMatchPage(page).goto(match.id);

		const phone = await secondUser(bravo[0].id);
		const laptop = await secondUser(bravo[0].id);
		await new FrontPage(phone.page).goto();
		await new FrontPage(laptop.page).goto();

		const phoneChat = new ChatSidebar(phone.page);
		const laptopChat = new ChatSidebar(laptop.page);

		await new ChatSidebar(page).chat().send("read me");

		await expect(phoneChat.locators.toggleUnreadBadge).toHaveText("1");
		await expect(laptopChat.locators.toggleUnreadBadge).toHaveText("1");

		await phoneChat.open();
		await phoneChat.openRoom(matchRoom);
		await expect(phoneChat.chat().message("read me")).toBeVisible();

		// the read indicator is posted debounced, leaving the page before that
		// only tells the server if the unload flushes it
		await new FrontPage(phone.page).goto();

		await new FrontPage(laptop.page).goto();
		await laptopChat.open();

		// the row being there proves the list was fetched, so the missing badge
		// is the server's count rather than a list that has not arrived yet
		await expect(laptopChat.roomRow(matchRoom)).toBeVisible();
		await expect(laptopChat.roomRowUnreadBadge(matchRoom)).toHaveCount(0);
	});

	test("Leaving a group takes its chat out of the sidebar without a reload", async ({
		page,
		factories,
	}) => {
		const [owner, member] = await factories.UserFactory.createMany(2);
		await factories.SQGroupFactory.create({
			memberUserIds: [owner.id, member.id],
		});

		await impersonate(page, member.id);
		const looking = new SendouQLookingPage(page);
		await looking.goto();

		const chat = new ChatSidebar(page);
		await expect(chat.locators.openChats).toHaveCount(1);

		const [groupRoom] = await fetchChatRooms(page);

		await looking.leaveGroup();

		await expect(chat.locators.openChats).toHaveCount(0);
		await expect(chat.locators.roomRows).toHaveCount(0);
		await expect(chat.locators.emptyState).toBeVisible();

		// and no reading the group's messages from outside it either
		await expect.poll(() => chatHistoryStatus(page, groupRoom.id)).toBe(403);
	});

	test("Staff observer: chats in the match room, reads the group chats", async ({
		page,
		secondUser,
		factories,
	}) => {
		const { match, alpha } = await createSendouQMatch(factories);
		const staff = await factories.UserFactory.createStaff();

		await impersonate(page, alpha[0].id);
		await new SendouQMatchPage(page).goto(match.id);

		const participantChat = new ChatSidebar(page);
		await participantChat.selectRoomTab("Group");
		await participantChat.chat().send("our own plan");
		await participantChat.selectRoomTab("Match");

		const observer = await secondUser(staff.id);
		await new SendouQMatchPage(observer.page).goto(match.id);

		const staffChat = new ChatSidebar(observer.page);

		// an observer chats alongside the participants in the match room
		await expect(staffChat.locators.openChats).toHaveCount(1);
		await staffChat.chat().send("staff here");

		await expect(participantChat.chat().message("staff here")).toBeVisible();

		await staffChat.backToRoomList();

		// the match room they are observing, plus both group chats to read
		await expect(staffChat.locators.roomRows).toHaveCount(3);

		await staffChat.openRoom("Group Alpha");

		await expect(staffChat.locators.headerSubtitle).toHaveText("Group Alpha");
		await expect(staffChat.chat().message("our own plan")).toBeVisible();
		await expect(staffChat.chat().locators.readOnlyNote).toBeVisible();
		await expect(staffChat.chat().locators.composer).toHaveCount(0);

		// an observed room is only theirs to read on the page that surfaced it:
		// leaving it closes the chat and returns them to their own room list
		await new SideNav(observer.page).goHome();

		await expect(staffChat.locators.openChats).toHaveCount(0);
		await expect(staffChat.locators.emptyState).toBeVisible();

		// the group chats are the staff member's to read, nobody else's
		await participantChat.backToRoomList();
		await expect(participantChat.locators.roomRows).toHaveCount(1);
	});

	test("Tournament organizer posts into a match chat and is labelled", async ({
		page,
		secondUser,
		factories,
	}) => {
		const { tournament, matchId } = await createInProgressMatch(factories, {
			name: "Chat Cup",
			friendId: NZAP_TEST_ID,
		});

		await impersonate(page, NZAP_TEST_ID);
		const matchPage = new TournamentMatchPage(page);
		await matchPage.goto({ tournamentId: tournament.id, matchId });

		// the tournament's author, and so its organizer
		const organizer = await secondUser();
		await new TournamentMatchPage(organizer.page).goto({
			tournamentId: tournament.id,
			matchId,
		});

		const organizerChat = new ChatSidebar(organizer.page);
		await organizerChat.chat().send("start when ready");

		const participantChat = new ChatSidebar(page);
		await expect(
			participantChat.chat().message("start when ready"),
		).toBeVisible();
		await expect(participantChat.chat().authorLabel("TO")).toBeVisible();
	});

	test("The card of a tournament opponent writing in the match chat shows their friend code", async ({
		page,
		secondUser,
		factories,
	}) => {
		const opponent = await factories.UserFactory.create({
			friendCode: "1234-5678-9012",
		});
		const { tournament, matchId } = await createInProgressMatch(factories, {
			name: "Chat Cup",
			friendId: NZAP_TEST_ID,
			opponentId: opponent.id,
		});

		const other = await secondUser(opponent.id);
		await new TournamentMatchPage(other.page).goto({
			tournamentId: tournament.id,
			matchId,
		});
		await new ChatSidebar(other.page).chat().send("add me");

		await impersonate(page, NZAP_TEST_ID);
		await new TournamentMatchPage(page).goto({
			tournamentId: tournament.id,
			matchId,
		});

		const card = await new ChatSidebar(page).chat().openAuthorCard("add me");
		await expect(card.friendCode("1234-5678-9012")).toBeVisible();
	});

	test("The card of a SendouQ opponent writing in the match chat shows their friend code", async ({
		page,
		secondUser,
		factories,
	}) => {
		const opponent = await factories.UserFactory.create({
			friendCode: "1234-5678-9012",
		});
		const { match, bravo } = await createSendouQMatch(factories, {
			alpha: [opponent],
		});

		const other = await secondUser(opponent.id);
		await new SendouQMatchPage(other.page).goto(match.id);
		await new ChatSidebar(other.page).chat().send("add me");

		await impersonate(page, bravo[0].id);
		await new SendouQMatchPage(page).goto(match.id);

		const card = await new ChatSidebar(page).chat().openAuthorCard("add me");
		await expect(card.friendCode("1234-5678-9012")).toBeVisible();
	});

	test("An observer coming back to a match chat sees what was said while they were away", async ({
		page,
		secondUser,
		factories,
	}) => {
		const { tournament, matchId } = await createInProgressMatch(factories, {
			name: "Chat Cup",
			friendId: NZAP_TEST_ID,
		});

		const participant = await secondUser(NZAP_TEST_ID);
		await new TournamentMatchPage(participant.page).goto({
			tournamentId: tournament.id,
			matchId,
		});
		const participantChat = new ChatSidebar(participant.page).chat();

		// the tournament's author, and so an observer of the match chat
		await impersonate(page);
		const brackets = new TournamentBracketsPage(page);
		await brackets.goto(tournament.id);

		const matchPage = await brackets.openMatch(matchId);
		const chat = new ChatSidebar(page);

		await expect(chat.locators.openChats).toHaveCount(1);

		// an observer is only pushed the room's messages while on the page that
		// surfaced it, so what is said from here on never reaches their history
		await matchPage.backToBracket();

		await participantChat.send("said while you were on the bracket");
		await expect(participantChat.locators.pendingMessages).toHaveCount(0);

		await brackets.openMatch(matchId);

		await expect(
			chat.chat().message("said while you were on the bracket"),
		).toBeVisible();
	});

	test("A closed room is readable by staff and denied to its participants", async ({
		page,
		secondUser,
		factories,
	}) => {
		const { match, alpha } = await createSendouQMatch(factories);
		const staff = await factories.UserFactory.createStaff();
		invariant(match.chatRoomId, "Match was created without a chat room");

		await impersonate(page, alpha[0].id);
		await new SendouQMatchPage(page).goto(match.id);
		const participantChat = new ChatSidebar(page);
		await participantChat.chat().send("before the room closed");
		// the message has to land before the room closes under it
		await expect(participantChat.chat().locators.pendingMessages).toHaveCount(
			0,
		);

		await factories.backdate("ChatRoom", match.chatRoomId, {
			expiresAt: timeAgo({ months: 2 }),
		});
		await runRoutine(page, "CloseExpiredChatRooms");

		const chatRoomId = match.chatRoomId;
		await expect.poll(() => chatHistoryStatus(page, chatRoomId)).toBe(403);

		const observer = await secondUser(staff.id);
		await new SendouQMatchPage(observer.page).goto(match.id);

		const staffChat = new ChatSidebar(observer.page);

		await expect(
			staffChat.chat().message("before the room closed"),
		).toBeVisible();
		await expect(staffChat.chat().locators.expiredNote).toBeVisible();
		await expect(staffChat.chat().locators.composer).toHaveCount(0);
	});

	test("An observer's message counts as unread away from the room's page", async ({
		page,
		secondUser,
		factories,
	}) => {
		const { match, alpha } = await createSendouQMatch(factories);
		const staff = await factories.UserFactory.createStaff();

		// away from the match page, with the chat closed: only the toggle's badge
		// tells the participant that anything was said
		await impersonate(page, alpha[0].id);
		await new FrontPage(page).goto();

		const chat = new ChatSidebar(page);
		await expect(chat.locators.toggleButton).toBeVisible();

		const observer = await secondUser(staff.id);
		await new SendouQMatchPage(observer.page).goto(match.id);
		await new ChatSidebar(observer.page).chat().send("staff ping");

		await expect(chat.locators.toggleUnreadBadge).toHaveText("1");
	});

	test("A system message renders live and moves the rooms to the inactive list", async ({
		page,
		secondUser,
		factories,
	}) => {
		const { match, alpha, bravo } = await createSendouQMatch(factories, {
			isReported: true,
		});

		// away from the match page, where the rooms are listed rather than combined
		await impersonate(page, alpha[0].id);
		await new FrontPage(page).goto();

		const alphaChat = new ChatSidebar(page);
		await alphaChat.open();

		// reporting already ended the reporter's group, the match room lives on
		await expect(alphaChat.roomRow(`Match #${match.id}`)).toBeVisible();
		await expect(alphaChat.locators.inactiveToggle).toHaveText(
			/Inactive \(1\)/,
		);

		const other = await secondUser(bravo[0].id);
		const matchPage = new SendouQMatchPage(other.page);
		await matchPage.goto(match.id);
		await matchPage.confirmScore();

		await expect(
			new ChatSidebar(other.page).chat().message(/confirmed score/),
		).toBeVisible();

		// concluding the match ended both groups and the match room with them,
		// but its unread system message keeps it listed until it is read
		await expect(alphaChat.roomRowUnreadBadge(`Match #${match.id}`)).toHaveText(
			"1",
		);
		await expect(alphaChat.locators.inactiveToggle).toHaveText(
			/Inactive \(1\)/,
		);

		await alphaChat.openRoom(`Match #${match.id}`);

		await expect(alphaChat.chat().message(/confirmed score/)).toBeVisible();

		await alphaChat.backToRoomList();

		await expect(alphaChat.locators.roomRows).toHaveCount(0);
		await expect(alphaChat.locators.inactiveToggle).toHaveText(
			/Inactive \(2\)/,
		);
	});

	test("Mobile: a chat panel opened before hydration fills in", async ({
		page,
		factories,
	}) => {
		const { match, bravo } = await createSendouQMatch(factories);

		await page.setViewportSize(MOBILE_VIEWPORT);
		await impersonate(page, bravo[0].id);

		const releaseScripts = await holdScripts(page);
		await new SendouQMatchPage(page).gotoWithoutHydrating(match.id);

		const mobileNav = new MobileNav(page);
		await mobileNav.openPanel("chat");

		releaseScripts();
		await expectIsHydrated(page);

		// the panel the user opened without waiting is adopted rather than left empty
		await expect(
			new ChatSidebar(page).locators.openChats.first(),
		).toBeVisible();
		await expect(mobileNav.tab("chat")).toHaveAttribute("data-active", "true");
	});

	test("Mobile: the chat waits behind the tab bar, then opens straight into the room", async ({
		page,
		secondUser,
		factories,
	}) => {
		const { match, alpha, bravo } = await createSendouQMatch(factories);

		await page.setViewportSize(MOBILE_VIEWPORT);
		await impersonate(page, bravo[0].id);
		await new SendouQMatchPage(page).goto(match.id);

		const mobileNav = new MobileNav(page);
		const chat = new ChatSidebar(page);

		// the route's rooms are made active but not opened: the match page keeps
		// the whole viewport until the user asks for the chat
		await expectIsHydrated(page);
		await expect(mobileNav.tab("chat")).toBeVisible();
		await expect(chat.locators.openChats).toHaveCount(0);

		const other = await secondUser(alpha[0].id);
		await new SendouQMatchPage(other.page).goto(match.id);
		await new ChatSidebar(other.page).chat().send("on my way");

		await expect(mobileNav.tabBadge("chat")).toHaveText("1");

		await mobileNav.openPanel("chat");

		// straight into the room rather than onto the room list
		await expect(chat.locators.splitPanels).toHaveCount(2);
		await expect(chat.chat().message("on my way")).toBeVisible();
		await expect(mobileNav.tabBadge("chat")).toHaveCount(0);

		await chat.chat().send("almost there");

		await expect(
			new ChatSidebar(other.page).chat().message("almost there"),
		).toBeVisible();

		await chat.close();

		await expect(chat.locators.openChats).toHaveCount(0);
	});

	test("Tablet: the chat is a modal, and leaving the page or the layout closes it", async ({
		page,
		secondUser,
		factories,
	}) => {
		const { match, alpha, bravo } = await createSendouQMatch(factories);
		const desktopViewport = page.viewportSize()!;
		const matchRoom = `Match #${match.id}`;

		await page.setViewportSize(TABLET_VIEWPORT);
		await impersonate(page, bravo[0].id);
		await new FrontPage(page).goto();

		const chat = new ChatSidebar(page);

		await expect(chat.locators.toggleButton).toBeVisible();
		await expect(chat.locators.modal).toHaveCount(0);

		const other = await secondUser(alpha[0].id);
		await new SendouQMatchPage(other.page).goto(match.id);
		await new ChatSidebar(other.page).chat().send("tablet ping");

		await expect(chat.locators.toggleUnreadBadge).toHaveText("1");

		await chat.open();

		await expect(chat.locators.modal).toBeVisible();
		await chat.openRoom(matchRoom);

		await expect(chat.chat().message("tablet ping")).toBeVisible();

		// following the room's own link is how a chat modal gets navigated out
		// of, and Layout closes it on the pathname change — where the desktop
		// rail deliberately stays open
		await chat.followRoomLink();

		await expect(page).toHaveURL(sendouQMatchPage(match.id));
		await expect(chat.locators.modal).toHaveCount(0);

		// the route made its rooms active without opening them, so the modal
		// comes back on the split view
		await chat.open();

		await expect(chat.locators.splitPanels).toHaveCount(2);

		await chat.chat().send("tablet pong");

		await expect(
			new ChatSidebar(other.page).chat().message("tablet pong"),
		).toBeVisible();

		// leaving the tablet range closes the modal too, but the chat stays
		// open, so the desktop rail takes over with the same rooms
		await page.setViewportSize(desktopViewport);

		await expect(chat.locators.modal).toHaveCount(0);
		await expect(chat.locators.splitPanels).toHaveCount(2);
	});
});
