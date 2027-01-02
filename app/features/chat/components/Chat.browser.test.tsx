import { useLocation } from "@solidjs/router";
import type { JSX } from "@solidjs/web";
import { type ComponentProps, createSignal, Show } from "solid-js";
import { afterEach, describe, expect, test, vi } from "vitest";
import { type Locator, userEvent } from "vitest/browser";
import avatarStyles from "~/components/Avatar.module.css";
import { Config } from "~/config";
import type { LoggedInUser } from "~/features/auth/core/user";
import type { EventsReadyState } from "~/features/events/events-client";
import type { UserCardData } from "~/features/user-card/user-card-types";
import * as PersistedState from "~/modules/persisted-state/persisted-state";
import { render } from "~/utils/test-render";
import { cooldownsPersisted } from "../chat-persisted";
import type {
	ChatMessageAuthor,
	ClientChatMessage,
	LinkEmbedData,
} from "../chat-types";
import { loadEmojiEntries } from "../emoji-data";
import { Chat } from "./Chat";
import styles from "./Message.module.css";

const CONNECTION_STATUS_GRACE_MS = 1_500;

const currentUser = {
	id: null as number | null,
	roles: [] as string[],
};

// the composer only sends over a live event stream, which the tests have none of
const readyStateStore = vi.hoisted(() => {
	let current = "CONNECTED";
	const listeners = new Set<() => void>();

	return {
		get: () => current,
		set: (next: string) => {
			current = next;
			for (const listener of listeners) listener();
		},
		subscribe: (listener: () => void) => {
			listeners.add(listener);
			return () => {
				listeners.delete(listener);
			};
		},
	};
});

vi.mock("~/features/events/events-hooks", async (importOriginal) => {
	const { useExternalStore } = await import("~/hooks/useExternalStore");

	return {
		...(await importOriginal<
			typeof import("~/features/events/events-hooks")
		>()),
		useEventsReadyState: () =>
			useExternalStore(
				readyStateStore.subscribe,
				readyStateStore.get,
				readyStateStore.get,
			),
	};
});

// stands in for the server function the tab's user card store loads cards with
const userCardsServer = vi.hoisted(() => ({
	cards: [] as UserCardData[],
	onLoad: undefined as (() => void) | undefined,
}));

vi.mock("~/features/user-card/api/user-card-queries", () => ({
	userCards: async (userIds: number[]) => {
		userCardsServer.onLoad?.();

		return Object.fromEntries(
			userCardsServer.cards
				.filter((card) => userIds.includes(card.id))
				.map((card) => [card.id, card]),
		);
	},
}));

vi.mock("~/features/user-card/api/user-card-friendship-queries", () => ({
	userCardFriendship: async () => ({
		isFriend: false,
		sentFriendRequest: false,
		incomingFriendRequestId: null,
		mutualFriends: [],
	}),
}));

// stands in for the chat's server functions: the own custom images the pickers load and the link embeds
const chatQueriesServer = vi.hoisted(() => ({
	ownImages: { stickers: [], emotes: [] } as {
		stickers: { id: number; name: string; fileName: string }[];
		emotes: { id: number; name: string; fileName: string }[];
	},
	linkEmbed: async (_path: string): Promise<unknown> => null,
}));

vi.mock("~/features/chat/api/chat-queries", () => ({
	ownCustomChatImages: async () => chatQueriesServer.ownImages,
	linkEmbed: (path: string) => chatQueriesServer.linkEmbed(path),
}));

const setReadyState = (next: EventsReadyState) => readyStateStore.set(next);

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const composerOf = (screen: { getByRole: Locator["getByRole"] }) =>
	screen.getByRole("combobox", { name: "Message" });

// emotes are images, so they show only as their alt text here
const draftOf = (composer: Locator) =>
	Array.from(composer.element().childNodes, (node) =>
		node instanceof HTMLImageElement ? node.alt : node.textContent,
	).join("");

afterEach(() => {
	setReadyState("CONNECTED");
	currentUser.id = null;
	currentUser.roles = [];
	PersistedState.write(cooldownsPersisted, {});
	chatQueriesServer.ownImages = { stickers: [], emotes: [] };
	chatQueriesServer.linkEmbed = async () => null;
	vi.restoreAllMocks();
});

const ALICE: ChatMessageAuthor = {
	id: 1,
	username: "Alice",
	avatar: null,
	customUrl: null,
	pronouns: null,
	chatNameHue: null,
};

function createMessage(
	overrides: Partial<ClientChatMessage> = {},
): ClientChatMessage {
	return {
		id: 1,
		roomId: 1,
		authorUserId: 1,
		type: null,
		contents: "Hello world",
		publicId: "publicid-1",
		createdAt: Temporal.Instant.fromEpochMilliseconds(1700000000 * 1000),
		author: ALICE,
		...overrides,
	};
}

function userCardData(
	user: Pick<UserCardData, "id" | "username">,
	overrides: Partial<UserCardData> = {},
): UserCardData {
	return {
		...user,
		avatar: null,
		customUrl: null,
		pronouns: null,
		banner: { type: "COLOR", hexCode: "#000000" },
		shortBio: `Bio of ${user.username}`,
		isPlaceholder: false,
		customTheme: null,
		freeAgentPostId: null,
		stream: null,
		privateNote: null,
		stats: [],
		...overrides,
	};
}

/** A resource route the components fetch, answered by a stubbed `fetch`; or a page the router renders by `element`. */
type TestRoute = {
	path: string;
	loader?: (args: { params: Record<string, string> }) => unknown;
	element?: JSX.Element;
};

// the cards a pressed user card loads
const stubUserCards = (cards: UserCardData[], onLoad?: () => void) => {
	userCardsServer.cards = cards;
	userCardsServer.onLoad = onLoad;
};

type ChatTestProps = Partial<ComponentProps<typeof Chat>>;

function renderChat(
	messages: ClientChatMessage[],
	props: ChatTestProps = {},
	{
		userCards = [],
		onUserCardLoad,
		extraRoutes = [],
	}: {
		userCards?: UserCardData[];
		onUserCardLoad?: () => void;
		extraRoutes?: TestRoute[];
	} = {},
) {
	stubUserCards(userCards, onUserCardLoad);
	const routes = extraRoutes;
	stubResourceRoutes(routes);

	return render(
		() => (
			<WithPages routes={routes}>
				<div style={{ width: "400px" }}>
					<Chat messages={messages} onSend={() => {}} {...props} />
				</div>
			</WithPages>
		),
		{ user: viewer() },
	);
}

async function renderChatWithControls(
	initialMessages: ClientChatMessage[],
	props: ChatTestProps = {},
) {
	const controls = {
		addMessage: (_msg: ClientChatMessage) => {},
	};

	function ChatHarness() {
		const [messages, setMessages] = createSignal(initialMessages);
		const [firstUnreadMessageId, setFirstUnreadMessageId] = createSignal(
			props.firstUnreadMessageId ?? null,
		);
		controls.addMessage = (msg) => setMessages((prev) => [...prev, msg]);

		return (
			<div style={{ width: "400px" }}>
				<Chat
					messages={messages()}
					onSend={() => {}}
					{...props}
					firstUnreadMessageId={firstUnreadMessageId()}
					onMarkRead={() => {
						setFirstUnreadMessageId(null);
						props.onMarkRead?.();
					}}
				/>
			</div>
		);
	}

	stubUserCards([]);
	stubResourceRoutes([]);

	return {
		screen: await render(() => <ChatHarness />, { user: viewer() }),
		controls,
	};
}

function viewer() {
	return currentUser.id === null
		? undefined
		: ({ id: currentUser.id, roles: currentUser.roles } as LoggedInUser);
}

function WithPages(props: { routes: TestRoute[]; children: JSX.Element }) {
	const location = useLocation();
	const page = () =>
		props.routes.find(
			(route) =>
				route.element !== undefined && matchPath(route.path, location.pathname),
		)?.element;

	return (
		<Show when={page()} fallback={props.children}>
			{(element) => <>{element()}</>}
		</Show>
	);
}

function stubResourceRoutes(routes: TestRoute[]) {
	const originalFetch = window.fetch.bind(window);
	vi.spyOn(window, "fetch").mockImplementation(async (input, init) => {
		const url = new URL(
			input instanceof Request ? input.url : String(input),
			window.location.href,
		);
		for (const route of routes) {
			const params = route.loader ? matchPath(route.path, url.pathname) : null;
			if (params) {
				return Response.json(await route.loader!({ params }));
			}
		}
		return originalFetch(input, init);
	});
}

function matchPath(pattern: string, pathname: string) {
	const patternSegments = pattern.split("/");
	const pathSegments = pathname.split("/");
	const params: Record<string, string> = {};
	for (const [idx, segment] of patternSegments.entries()) {
		if (segment === "*") return params;
		const pathSegment = pathSegments[idx];
		if (pathSegment === undefined) return null;
		if (segment.startsWith(":")) {
			params[segment.slice(1)] = pathSegment;
		} else if (segment !== pathSegment) {
			return null;
		}
	}
	return patternSegments.length === pathSegments.length ? params : null;
}

function manyMessages(count: number) {
	return Array.from({ length: count }, (_, i) =>
		createMessage({
			id: i + 1,
			publicId: `publicid-${i + 1}`,
			contents: `Message ${i + 1}`,
		}),
	);
}

function isScrolledToBottom(element: HTMLElement) {
	return element.scrollTop + element.clientHeight >= element.scrollHeight - 2;
}

function scrollLogAsUser(element: HTMLElement, scrollTop: number) {
	element.dispatchEvent(new WheelEvent("wheel", { deltaY: -100 }));
	element.scrollTop = scrollTop;
	element.dispatchEvent(new Event("scroll"));
}

function distanceFromLogTop(element: Element, log: HTMLElement) {
	return element.getBoundingClientRect().top - log.getBoundingClientRect().top;
}

async function renderScrolledAwayFromUnread(
	scrollBy: number,
	props: ChatTestProps = {},
) {
	const { screen, controls } = await renderChatWithControls(manyMessages(100), {
		firstUnreadMessageId: 31,
		...props,
	});
	const log = screen.getByRole("log").element() as HTMLElement;
	const divider = screen.getByTestId("chat-unread-divider");
	await vi.waitFor(() => {
		expect(distanceFromLogTop(divider.element(), log)).toBeGreaterThanOrEqual(
			0,
		);
	});

	const scrollTop = Math.max(0, log.scrollTop + scrollBy);
	scrollLogAsUser(log, scrollTop);
	await vi.waitFor(() => {
		expect(log.scrollTop).toBe(scrollTop);
	});

	controls.addMessage(
		createMessage({ id: 101, publicId: "publicid-new", contents: "Arrived" }),
	);
	await expect
		.element(screen.getByTestId("chat-new-messages-bar"))
		.toBeInTheDocument();

	return { screen, log, divider };
}

describe("Chat", () => {
	test("renders messages inside a virtualized log", async () => {
		const screen = await renderChat([
			createMessage({
				id: 1,
				publicId: "publicid-1",
				contents: "First message",
			}),
			createMessage({
				id: 2,
				publicId: "publicid-2",
				contents: "Second message",
			}),
		]);

		await expect.element(screen.getByRole("log")).toBeInTheDocument();
		await expect.element(screen.getByText("First message")).toBeInTheDocument();
		await expect
			.element(screen.getByText("Second message"))
			.toBeInTheDocument();
		expect(screen.getByTestId("chat-message-row").elements()).toHaveLength(2);
	});

	test("virtualizes a long list into a scrollable region taller than its viewport", async () => {
		const screen = await renderChat(manyMessages(100));

		const log = screen.getByRole("log").element() as HTMLElement;
		await expect.element(screen.getByRole("log")).toBeInTheDocument();

		const scrollContent = log.querySelector(
			":scope > div",
		) as HTMLElement | null;
		const messageRow = log.querySelector(
			"[data-testid=chat-message-row]",
		) as HTMLElement | null;

		expect(scrollContent).not.toBeNull();
		expect(scrollContent!.offsetHeight).toBeGreaterThan(log.clientHeight);
		expect(getComputedStyle(messageRow!).position).toBe("absolute");
	});

	test.each([
		{ why: "no space without messages", count: 0, min: 0, max: 0 },
		{ why: "the height of a single message", count: 1, min: 30, max: 120 },
		{ why: "a scrolling log at the limit", count: 100, min: 311, max: 520 },
	])("a log fitting its messages takes $why", async (row) => {
		const screen = await renderChat(manyMessages(row.count), {
			fitsMessages: true,
		});
		const height = () =>
			screen.getByRole("log").element().getBoundingClientRect().height;

		await expect.poll(height).toBeGreaterThanOrEqual(row.min);
		await expect.poll(height).toBeLessThanOrEqual(row.max);
	});

	test("renders system messages with the author interpolated", async () => {
		const screen = await renderChat([
			createMessage({
				type: "USER_LEFT",
				contents: null,
				author: { ...ALICE, username: "Bob" },
			}),
		]);

		await expect
			.element(screen.getByText("Bob left the group"))
			.toBeInTheDocument();
	});

	test("renders no composer for a viewer who may only read the room", async () => {
		const screen = await renderChat([createMessage()], { readOnly: true });

		await expect.element(screen.getByText("Read-only")).toBeInTheDocument();
		expect(composerOf(screen).elements()).toHaveLength(0);
	});

	test("sends the draft on enter and clears the composer", async () => {
		const onSend = vi.fn();
		const screen = await renderChat([createMessage()], { onSend });

		const composer = composerOf(screen);
		await composer.fill("hello there");
		await userEvent.keyboard("{Enter}");

		expect(onSend).toHaveBeenCalledWith({
			publicId: expect.any(String),
			contents: "hello there",
		});
		await expect.poll(() => draftOf(composer)).toBe("");
	});

	test("grows the composer with the draft up to five lines, then scrolls it", async () => {
		const screen = await renderChat([createMessage()]);
		const composer = composerOf(screen);
		const input = composer.element();
		const sendButton = screen.getByTestId("chat-submit-button").element();
		const heightOf = (element: Element) =>
			element.getBoundingClientRect().height;
		const lineHeight = Number.parseFloat(getComputedStyle(input).lineHeight);
		const singleLineHeight = heightOf(input);
		expect(heightOf(sendButton)).toBeCloseTo(singleLineHeight, 0);

		await composer.fill("word ".repeat(20));
		await vi.waitFor(() => {
			expect(heightOf(input)).toBeGreaterThan(singleLineHeight + lineHeight);
		});
		expect(input.scrollHeight).toBe(input.clientHeight);
		expect(heightOf(sendButton)).toBeCloseTo(heightOf(input), 0);

		await composer.fill("mm ".repeat(66));
		await vi.waitFor(() => {
			expect(input.scrollHeight).toBeGreaterThan(input.clientHeight);
		});
		expect(heightOf(input)).toBeCloseTo(singleLineHeight + 4 * lineHeight, 0);

		await composer.fill("");
		await vi.waitFor(() => {
			expect(heightOf(input)).toBeCloseTo(singleLineHeight, 0);
		});
	});

	test("adds a line break on shift+enter and sends with at most one blank line in a row", async () => {
		const onSend = vi.fn();
		const screen = await renderChat([createMessage()], { onSend });

		await composerOf(screen).click();
		await userEvent.keyboard(
			"first{Shift>}{Enter}{Enter}{Enter}{Enter}{/Shift}second",
		);
		expect(onSend).not.toHaveBeenCalled();

		await userEvent.keyboard("{Enter}");
		expect(onSend).toHaveBeenCalledWith({
			publicId: expect.any(String),
			contents: "first\n\nsecond",
		});
	});

	test("adds a line break on enter with a phone keyboard, leaving sending to the button", async () => {
		vi.spyOn(window, "matchMedia").mockImplementation(
			(query) =>
				({
					matches: query === "(pointer: coarse)",
					media: query,
					addEventListener: () => {},
					removeEventListener: () => {},
				}) as unknown as MediaQueryList,
		);
		const onSend = vi.fn();
		const screen = await renderChat([createMessage()], { onSend });
		const composer = composerOf(screen);

		await composer.click();
		await userEvent.keyboard("first{Enter}second");
		expect(onSend).not.toHaveBeenCalled();
		await expect.poll(() => draftOf(composer)).toBe("first\nsecond");

		await screen.getByTestId("chat-submit-button").click();
		expect(onSend).toHaveBeenCalledWith({
			publicId: expect.any(String),
			contents: "first\nsecond",
		});
	});

	test("rings the joined composer row while the input or the send button has keyboard focus", async () => {
		const screen = await renderChat([createMessage()]);

		const composer = composerOf(screen);
		const row = (composer.element() as HTMLElement).parentElement!;
		const sendButton = screen.getByTestId("chat-submit-button");
		expect(getComputedStyle(row).outlineStyle).toBe("none");

		await composer.fill("hi");
		await vi.waitFor(() => {
			expect(getComputedStyle(row).outlineStyle).toBe("solid");
		});
		expect(getComputedStyle(composer.element()).outlineStyle).toBe("none");

		await userEvent.keyboard("{Tab}");
		await expect.element(sendButton).toHaveFocus();
		expect(getComputedStyle(row).outlineStyle).toBe("solid");
		expect(getComputedStyle(sendButton.element()).boxShadow).not.toBe("none");
	});

	test("shows the character count in the status once close to the limit", async () => {
		const screen = await renderChat([createMessage()]);
		const composer = composerOf(screen);

		await composer.fill("a".repeat(150));
		expect(screen.getByRole("status").elements()).toHaveLength(0);

		await composer.fill("a".repeat(170));
		await expect
			.element(screen.getByRole("status"))
			.toHaveTextContent("170/200 characters");
	});

	test("takes messages up to a longer limit of the room, e.g. a helpdesk thread", async () => {
		const onSend = vi.fn();
		const screen = await renderChat([createMessage()], {
			onSend,
			messageMaxLength: 500,
		});
		const composer = composerOf(screen);

		await composer.fill("a".repeat(450));
		expect(screen.getByRole("status").elements()).toHaveLength(0);

		await composer.fill("a".repeat(480));
		await expect
			.element(screen.getByRole("status"))
			.toHaveTextContent("480/500 characters");

		await userEvent.keyboard("{Enter}");
		expect(onSend).toHaveBeenCalledWith({
			publicId: expect.any(String),
			contents: "a".repeat(480),
		});
	});

	test("counts emoji by the length they are sent as, so a full count is still sendable", async () => {
		const onSend = vi.fn();
		const screen = await renderChat([createMessage()], { onSend });
		const composer = composerOf(screen);

		await composer.fill("😀".repeat(150));
		await expect
			.element(screen.getByRole("status"))
			.toHaveTextContent("195/200 characters");

		await userEvent.keyboard("{Enter}");
		expect(onSend).toHaveBeenCalledWith({
			publicId: expect.any(String),
			contents: "<emoji-1f600>".repeat(150),
		});
	});

	test("a blank draft is not sent", async () => {
		const onSend = vi.fn();
		const screen = await renderChat([createMessage()], { onSend });

		const composer = composerOf(screen);
		await composer.fill("   ");
		await userEvent.keyboard("{Enter}");

		expect(onSend).not.toHaveBeenCalled();
	});

	test("offers retrying a failed send, not one still pending", async () => {
		const onRetry = vi.fn();
		const screen = await renderChat(
			[
				createMessage({
					id: 0,
					publicId: "failed1234",
					contents: "Lost",
					pending: true,
					failed: true,
				}),
				createMessage({
					id: 0,
					publicId: "pending123",
					contents: "On its way",
					pending: true,
				}),
			],
			{ onRetry },
		);

		const retryButtons = screen.getByRole("button", {
			name: "Not sent, retry",
		});
		await expect.element(retryButtons).toBeInTheDocument();
		expect(retryButtons.elements()).toHaveLength(1);

		await retryButtons.click();
		expect(onRetry).toHaveBeenCalledWith("failed1234");
	});

	describe("replies", () => {
		const BOB: ChatMessageAuthor = { ...ALICE, id: 2, username: "Bob" };
		const original = createMessage({
			id: 5,
			publicId: "original",
			contents: "who is hosting?",
		});

		test("replies to a message, sending the reply with its token", async () => {
			const onSend = vi.fn();
			const screen = await renderChat([original], { onSend });

			await screen.getByRole("button", { name: "Reply" }).click();
			await expect
				.element(screen.getByText("Replying to Alice"))
				.toBeInTheDocument();
			await expect.element(composerOf(screen)).toHaveFocus();

			await userEvent.keyboard("me{Enter}");
			expect(onSend).toHaveBeenCalledWith({
				publicId: expect.any(String),
				contents: "<reply-5> me",
			});
			expect(screen.getByText("Replying to Alice").elements()).toHaveLength(0);
		});

		test("highlights the message being replied to while the reply is held", async () => {
			const screen = await renderChat([original]);
			const isReplyTarget = () =>
				screen
					.getByTestId("chat-message-row")
					.element()
					.firstElementChild?.classList.contains(styles.messageReplyTarget);

			await expect.element(screen.getByText("who is hosting?")).toBeVisible();
			expect(isReplyTarget()).toBe(false);

			await screen.getByRole("button", { name: "Reply" }).click();
			expect(isReplyTarget()).toBe(true);

			await screen.getByRole("button", { name: "Cancel reply" }).click();
			expect(isReplyTarget()).toBe(false);
		});

		test("cancels the reply with its button or escape", async () => {
			const screen = await renderChat([original]);
			const replyingTo = () => screen.getByText("Replying to Alice").elements();

			await screen.getByRole("button", { name: "Reply" }).click();
			await screen.getByRole("button", { name: "Cancel reply" }).click();
			expect(replyingTo()).toHaveLength(0);

			await screen.getByRole("button", { name: "Reply" }).click();
			await userEvent.keyboard("{Escape}");
			expect(replyingTo()).toHaveLength(0);
		});

		test("shows what a reply replies to above it", async () => {
			const screen = await renderChat([
				original,
				createMessage({
					id: 6,
					publicId: "reply",
					authorUserId: 2,
					author: BOB,
					contents: "<reply-5> me",
				}),
				createMessage({
					id: 7,
					publicId: "lost",
					authorUserId: 2,
					author: BOB,
					contents: "<reply-1> long ago",
				}),
			]);

			await expect.element(screen.getByText("@Alice")).toBeInTheDocument();
			const [replyAuthorName] = screen
				.getByText("Bob", { exact: true })
				.elements();
			expect(
				screen
					.getByText("@Alice")
					.element()
					.compareDocumentPosition(replyAuthorName) &
					Node.DOCUMENT_POSITION_FOLLOWING,
			).toBeTruthy();
			expect(
				screen.getByText("who is hosting?", { exact: true }).elements(),
			).toHaveLength(2);
			await expect
				.element(screen.getByText("Original message not loaded"))
				.toBeInTheDocument();
		});

		test("highlights a reply to the viewer", async () => {
			currentUser.id = ALICE.id;
			const screen = await renderChat([
				original,
				createMessage({
					id: 6,
					publicId: "reply",
					authorUserId: 2,
					author: BOB,
					contents: "<reply-5> me",
				}),
			]);

			const [originalRow, replyRow] = screen
				.getByTestId("chat-message-row")
				.elements();
			await vi.waitFor(() => {
				expect(
					replyRow.firstElementChild?.classList.contains(
						styles.messageMentionsYou,
					),
				).toBe(true);
			});
			expect(
				originalRow.firstElementChild?.classList.contains(
					styles.messageMentionsYou,
				),
			).toBe(false);
		});

		describe("jumping to the original", () => {
			const history = [
				...manyMessages(60),
				createMessage({
					id: 61,
					publicId: "reply",
					authorUserId: 2,
					author: BOB,
					contents: "<reply-3> answer",
				}),
			];

			const isInView = (row: Element, log: Element) => {
				const rowRect = row.getBoundingClientRect();
				const logRect = log.getBoundingClientRect();
				return rowRect.top >= logRect.top && rowRect.bottom <= logRect.bottom;
			};

			test("clicking a reply reference scrolls to the original and flashes it", async () => {
				const screen = await renderChat(history);
				const log = screen.getByRole("log").element();

				await screen.getByRole("button", { name: /@Alice/ }).click();

				await vi.waitFor(() => {
					const originalMessage = screen
						.getByText("Message 3", { exact: true })
						.element()
						.closest(`.${styles.message}`)!;
					expect(isInView(originalMessage, log)).toBe(true);
					expect(originalMessage.classList.contains(styles.messageFlash)).toBe(
						true,
					);
				});
			});

			test("clicking 'replying to' scrolls back to the message being replied to", async () => {
				const screen = await renderChat(history);
				const log = screen.getByRole("log").element() as HTMLElement;

				await expect.element(screen.getByText("answer")).toBeInTheDocument();
				await screen.getByRole("button", { name: "Reply" }).last().click();
				log.dispatchEvent(new WheelEvent("wheel", { deltaY: -100 }));
				log.scrollTop = 0;
				log.dispatchEvent(new Event("scroll"));
				await expect
					.element(screen.getByText("answer"))
					.not.toBeInTheDocument();

				await screen.getByRole("button", { name: "Replying to Bob" }).click();

				await vi.waitFor(() => {
					const reply = screen.getByText("answer").element();
					expect(isInView(reply, log)).toBe(true);
				});
			});
		});

		test("offers no reply where the viewer can not post", async () => {
			const screen = await renderChat([original], { readOnly: true });

			await expect
				.element(screen.getByText("who is hosting?"))
				.toBeInTheDocument();
			expect(
				screen.getByRole("button", { name: "Reply" }).elements(),
			).toHaveLength(0);
		});
	});

	describe("stickers", () => {
		const renderComposer = async () => {
			const onSend = vi.fn();
			const screen = await renderChat([], { onSend });
			const composer = composerOf(screen);
			await composer.click();

			return { screen, composer, onSend };
		};

		test("picks a sticker with +, sends it after the text, then holds the next one back", async () => {
			const { screen, composer, onSend } = await renderComposer();

			await userEvent.keyboard("gg all +bo");
			await expect
				.element(screen.getByRole("option", { name: "Booyah", exact: true }))
				.toBeVisible();
			await userEvent.keyboard("{Enter}");

			await expect.poll(() => draftOf(composer)).toBe("gg all ");
			await expect
				.element(screen.getByText("Booyah", { exact: true }))
				.toBeVisible();

			await userEvent.keyboard("{Enter}");
			expect(onSend).toHaveBeenCalledWith({
				publicId: expect.any(String),
				contents: "gg all <sticker-booyah>",
			});
			expect(
				screen.getByRole("button", { name: "Remove sticker" }).elements(),
			).toHaveLength(0);

			await userEvent.keyboard("+sorry{Enter}");
			await expect
				.element(screen.getByRole("status"))
				.toHaveTextContent(/You can send a sticker again in \d+s/);
			await expect
				.element(screen.getByTestId("chat-submit-button"))
				.toBeDisabled();
		});

		test("picking another sticker replaces the picked one, the remove button drops it", async () => {
			const { screen } = await renderComposer();

			await userEvent.keyboard("+booyah{Enter}");
			await userEvent.keyboard("+stare{Enter}");
			await expect
				.element(screen.getByText("Stare", { exact: true }))
				.toBeVisible();
			expect(
				screen.getByText("Booyah", { exact: true }).elements(),
			).toHaveLength(0);

			await screen.getByRole("button", { name: "Remove sticker" }).click();
			expect(
				screen.getByText("Stare", { exact: true }).elements(),
			).toHaveLength(0);
		});

		test("escape, or backspace in an empty input, removes the picked sticker", async () => {
			const { screen } = await renderComposer();
			const removeButton = () =>
				screen.getByRole("button", { name: "Remove sticker" }).elements();

			await userEvent.keyboard("+booyah{Enter}");
			expect(removeButton()).toHaveLength(1);
			await userEvent.keyboard("{Escape}");
			expect(removeButton()).toHaveLength(0);

			await userEvent.keyboard("+booyah{Enter}a{Backspace}");
			expect(removeButton()).toHaveLength(1);
			await userEvent.keyboard("{Backspace}");
			expect(removeButton()).toHaveLength(0);
		});

		test("scrolls the suggestion moved to with the keyboard into view", async () => {
			const { screen } = await renderComposer();

			await userEvent.keyboard("+");
			const listbox = screen.getByRole("listbox");
			await expect.element(listbox).toBeVisible();
			await userEvent.keyboard("{ArrowUp}");

			const lastOption = screen.getByRole("option").last();
			await expect.element(lastOption).toHaveAttribute("aria-selected", "true");
			await vi.waitFor(() => {
				const popover = listbox
					.element()
					.parentElement!.getBoundingClientRect();
				const option = lastOption.element().getBoundingClientRect();
				expect(option.bottom).toBeLessThanOrEqual(popover.bottom + 1);
				expect(option.top).toBeGreaterThanOrEqual(popover.top - 1);
			});
		});

		// a scroll lock doesn't hold with the mobile keyboard open, so the list must not hand its scroll over
		test("scrolling past the end of the suggestions doesn't scroll the page", async () => {
			const pageContent = document.createElement("div");
			pageContent.style.height = "300vh";
			document.body.append(pageContent);
			try {
				const { screen } = await renderComposer();

				await userEvent.keyboard("+");
				const listbox = screen.getByRole("listbox");
				await expect.element(listbox).toBeVisible();
				const popover = listbox.element().parentElement!;
				// the space left above a mobile keyboard, too short for the eight suggestions
				popover.style.maxHeight = "120px";
				expect(popover.scrollHeight).toBeGreaterThan(popover.clientHeight);

				await userEvent.wheel(popover, { delta: { y: 2_000 } });
				await userEvent.wheel(popover, { delta: { y: 2_000 } });
				await wait(100);

				expect(window.scrollY).toBe(0);
			} finally {
				pageContent.remove();
				window.scrollTo(0, 0);
			}
		});

		describe("custom stickers", () => {
			const OWN_STICKERS = [
				{ id: 5, name: "Booyah wow", fileName: "chat-sticker-1-1-a.gif" },
				{ id: 6, name: "Party", fileName: "chat-sticker-1-2-b.png" },
			];
			const serveOwnStickers = () => {
				chatQueriesServer.ownImages = { stickers: OWN_STICKERS, emotes: [] };
			};

			test("a supporter's own stickers are listed first and sent by their id", async () => {
				currentUser.id = ALICE.id;
				currentUser.roles = ["SUPPORTER"];
				const onSend = vi.fn();
				serveOwnStickers();
				const screen = await renderChat([], { onSend });
				await composerOf(screen).click();

				await userEvent.keyboard("+boo");
				const options = screen.getByRole("option");
				await expect.element(options.first()).toHaveTextContent("Booyah wow");
				await expect.element(options.nth(1)).toHaveTextContent("Booyah");
				await userEvent.keyboard("{Enter}{Enter}");

				expect(onSend).toHaveBeenCalledWith({
					publicId: expect.any(String),
					contents: "<sticker-5>",
				});
			});

			test("a sticker added since is listed once the message box is focused again", async () => {
				currentUser.id = ALICE.id;
				currentUser.roles = ["SUPPORTER"];
				const screen = await renderChat([]);
				await composerOf(screen).click();
				await userEvent.keyboard("+party");
				await expect.element(composerOf(screen)).toHaveTextContent("+party");
				expect(screen.getByRole("option").elements()).toHaveLength(0);

				serveOwnStickers();
				composerOf(screen).element().blur();
				await composerOf(screen).click();

				await expect
					.element(screen.getByRole("option", { name: "Party" }))
					.toBeInTheDocument();
			});

			test("someone who isn't a supporter gets only the built-in stickers", async () => {
				currentUser.id = ALICE.id;
				serveOwnStickers();
				const screen = await renderChat([]);
				await composerOf(screen).click();

				await userEvent.keyboard("+");
				await expect
					.element(screen.getByRole("option").first())
					.toHaveTextContent("Booyah");
				expect(
					screen.getByRole("option", { name: "Party" }).elements(),
				).toHaveLength(0);
			});

			test("renders a message's custom sticker, or a placeholder once a moderator removed it", async () => {
				const screen = await renderChat([
					createMessage({
						id: 1,
						publicId: "publicid-1",
						contents: "<sticker-5>",
						customSticker: { ...OWN_STICKERS[0], removed: false },
					}),
					createMessage({
						id: 2,
						publicId: "publicid-2",
						contents: "<sticker-7>",
						customSticker: { id: 7, removed: true },
					}),
				]);

				const [shown, removed] = screen
					.getByTestId("chat-message-sticker")
					.elements();
				expect(shown.querySelector("img")?.alt).toBe("Booyah wow");
				expect(removed).toHaveTextContent("Sticker removed");
				expect(removed.querySelector("img")).toBeNull();
			});

			test("staff copy a custom sticker's id by clicking it", async () => {
				currentUser.id = ALICE.id;
				currentUser.roles = ["STAFF"];
				const writeText = vi
					.spyOn(navigator.clipboard, "writeText")
					.mockResolvedValue();
				const screen = await renderChat([
					createMessage({
						contents: "<sticker-5>",
						customSticker: { ...OWN_STICKERS[0], removed: false },
					}),
				]);

				await screen.getByRole("button", { name: "Copy sticker id 5" }).click();

				expect(writeText).toHaveBeenCalledWith("5");
			});
		});

		test("renders a message's sticker below its text", async () => {
			const screen = await renderChat([
				createMessage({ contents: "gg all <sticker-booyah>" }),
			]);

			const text = screen.getByText("gg all");
			const sticker = screen.getByTestId("chat-message-sticker");
			await expect.element(sticker).toBeInTheDocument();
			expect(sticker.element().querySelector("img")?.alt).toBe("Booyah");
			expect(
				text.element().compareDocumentPosition(sticker.element()) &
					Node.DOCUMENT_POSITION_FOLLOWING,
			).toBeTruthy();
		});
	});

	describe("emojis and emotes", () => {
		const renderComposer = async () => {
			const onSend = vi.fn();
			const screen = await renderChat([], { onSend });
			const composer = composerOf(screen);
			await composer.click();

			return { screen, composer, onSend };
		};

		test("picks an emoji with : and sends it as a token", async () => {
			const { screen, composer, onSend } = await renderComposer();

			await userEvent.keyboard("gg :thumbs");
			await expect
				.element(screen.getByRole("option", { name: ":thumbsup:" }))
				.toBeVisible();
			await expect
				.element(screen.getByRole("listbox"))
				.toHaveAccessibleName("Emoji suggestions");
			await userEvent.keyboard("{Enter}");
			await expect.poll(() => draftOf(composer)).toBe("gg 👍 ");

			await userEvent.keyboard("{Enter}");
			expect(onSend).toHaveBeenCalledWith({
				publicId: expect.any(String),
				contents: "gg <emoji-1f44d>",
			});
		});

		test("the closing : turns a known shortcode into its emoji, an unknown one stays text", async () => {
			await loadEmojiEntries();
			const { composer, onSend } = await renderComposer();

			await userEvent.keyboard("nice :joy: :nope: ");
			await expect.poll(() => draftOf(composer)).toBe("nice 😂 :nope: ");

			await userEvent.keyboard("{Enter}");
			expect(onSend).toHaveBeenCalledWith({
				publicId: expect.any(String),
				contents: "nice <emoji-1f602> :nope:",
			});
		});

		test("a one letter query like :D suggests nothing, so enter still sends", async () => {
			await loadEmojiEntries();
			const { screen, onSend } = await renderComposer();

			await userEvent.keyboard("lol :D");
			expect(screen.getByRole("option").elements()).toHaveLength(0);
			await userEvent.keyboard("{Enter}");
			expect(onSend).toHaveBeenCalledWith({
				publicId: expect.any(String),
				contents: "lol :D",
			});
		});

		test(":+ starts an emoji query, not a sticker one", async () => {
			const { screen } = await renderComposer();

			await userEvent.keyboard(":+");
			expect(screen.getByRole("option").elements()).toHaveLength(0);
			await userEvent.keyboard("1");
			await expect
				.element(screen.getByRole("option", { name: ":+1:" }))
				.toBeVisible();
		});

		test("picks a weapon emote, sending it as a token", async () => {
			const { screen, composer, onSend } = await renderComposer();

			await userEvent.keyboard("main :splatters");
			await expect
				.element(
					screen.getByRole("option", { name: ":splattershot:", exact: true }),
				)
				.toBeVisible();
			await userEvent.keyboard("{Enter}");
			await expect
				.element(composer.getByRole("img", { name: ":splattershot:" }))
				.toBeVisible();
			await expect.poll(() => draftOf(composer)).toBe("main :splattershot: ");

			await userEvent.keyboard("{Enter}");
			expect(onSend).toHaveBeenCalledWith({
				publicId: expect.any(String),
				contents: "main <emote-weapon-40>",
			});
		});

		test("picks a mode emote", async () => {
			const { screen, onSend } = await renderComposer();

			await userEvent.keyboard("next :splat_z");
			await expect
				.element(
					screen.getByRole("option", { name: ":splat_zones:", exact: true }),
				)
				.toBeVisible();
			await userEvent.keyboard("{Enter}{Enter}");

			expect(onSend).toHaveBeenCalledWith({
				publicId: expect.any(String),
				contents: "next <emote-mode-SZ>",
			});
		});

		test("adds no second space after a picked suggestion with one already after it", async () => {
			const { screen, composer } = await renderComposer();

			await userEvent.keyboard(
				"gg  ok{ArrowLeft}{ArrowLeft}{ArrowLeft}:thumbs",
			);
			await expect
				.element(screen.getByRole("option", { name: ":thumbsup:" }))
				.toBeVisible();
			await userEvent.keyboard("{Enter}");

			await expect.poll(() => draftOf(composer)).toBe("gg 👍 ok");
		});

		test("a page's name typed by hand is its emote, even where an emoji shares the name", async () => {
			await loadEmojiEntries();
			const { composer, onSend } = await renderComposer();

			await userEvent.keyboard("see :calendar: ");
			await expect
				.element(composer.getByRole("img", { name: ":calendar:" }))
				.toBeVisible();
			await expect.poll(() => draftOf(composer)).toBe("see :calendar: ");

			await userEvent.keyboard("{Enter}");
			expect(onSend).toHaveBeenCalledWith({
				publicId: expect.any(String),
				contents: "see <emote-nav-calendar>",
			});
		});

		test("renders emote tokens as images, named in reply snippets", async () => {
			const screen = await renderChat([
				createMessage({ contents: "main <emote-weapon-40>" }),
				createMessage({
					id: 2,
					publicId: "reply",
					contents: "<reply-1> same",
				}),
			]);

			const emote = screen.getByRole("img", { name: ":splattershot:" });
			await expect.element(emote).toBeInTheDocument();
			// flows inside the line of text, not on a line of its own
			expect(getComputedStyle(emote.element()).display).toBe("inline-block");
			expect(emote.element().getAttribute("src")).toMatch(
				/main-weapons\/40\.avif$/,
			);
			await expect
				.element(screen.getByText("main :splattershot:", { exact: true }))
				.toBeInTheDocument();
		});

		describe("custom emotes", () => {
			const OWN_EMOTES = [
				{ id: 5, name: "splat_party", fileName: "chat-emote-1-1-party.png" },
				{ id: 6, name: "joy", fileName: "chat-emote-1-2-joy.png" },
			];
			const serveOwnEmotes = () => {
				chatQueriesServer.ownImages = { stickers: [], emotes: OWN_EMOTES };
			};

			const renderAsSupporter = async () => {
				currentUser.id = ALICE.id;
				currentUser.roles = ["SUPPORTER"];
				const onSend = vi.fn();
				serveOwnEmotes();
				const screen = await renderChat([], { onSend });
				const composer = composerOf(screen);
				await composer.click();

				return { screen, composer, onSend };
			};

			test("a supporter's own emotes are listed first, shown in the box and sent by their id", async () => {
				const { screen, composer, onSend } = await renderAsSupporter();

				await userEvent.keyboard("gg :splat");
				const options = screen.getByRole("option");
				await expect
					.element(
						screen.getByRole("option", { name: ":splattershot:", exact: true }),
					)
					.toBeVisible();
				await expect
					.element(options.first())
					.toHaveTextContent(":splat_party:");
				await userEvent.keyboard("{Enter}");
				const emote = composer.getByRole("img", { name: ":splat_party:" });
				await expect.element(emote).toBeVisible();
				expect(emote.element().getAttribute("src")).toMatch(
					/chat-emote-1-1-party\.png$/,
				);

				await userEvent.keyboard("{Enter}");
				expect(onSend).toHaveBeenCalledWith({
					publicId: expect.any(String),
					contents: "gg <emote-5>",
				});
			});

			test("an own emote's name typed by hand is the emote, even where an emoji shares the name", async () => {
				await loadEmojiEntries();
				const { screen, composer, onSend } = await renderAsSupporter();

				await userEvent.keyboard("lol :jo");
				await expect
					.poll(() =>
						screen
							.getByRole("option")
							.first()
							.element()
							.querySelector("img")
							?.getAttribute("src"),
					)
					.toMatch(/chat-emote-1-2-joy\.png$/);
				await userEvent.keyboard("y: ");
				await expect
					.element(composer.getByRole("img", { name: ":joy:" }))
					.toBeVisible();

				await userEvent.keyboard("{Enter}");
				expect(onSend).toHaveBeenCalledWith({
					publicId: expect.any(String),
					contents: "lol <emote-6>",
				});
			});

			test("someone who isn't a supporter gets no custom emotes", async () => {
				currentUser.id = ALICE.id;
				serveOwnEmotes();
				const screen = await renderChat([]);
				await composerOf(screen).click();

				await userEvent.keyboard(":splat");
				await expect
					.element(
						screen.getByRole("option", { name: ":splattershot:", exact: true }),
					)
					.toBeVisible();
				expect(
					screen.getByRole("option", { name: ":splat_party:" }).elements(),
				).toHaveLength(0);
			});

			test("renders a message's custom emotes, a placeholder for a removed one, and names them in reply snippets", async () => {
				const screen = await renderChat([
					createMessage({
						contents: "gg <emote-5> <emote-7>",
						customEmotes: [
							{ ...OWN_EMOTES[0], removed: false },
							{ id: 7, removed: true },
						],
					}),
					createMessage({
						id: 2,
						publicId: "reply",
						contents: "<reply-1> same",
					}),
				]);

				const emote = screen.getByRole("img", { name: ":splat_party:" });
				await expect.element(emote).toBeInTheDocument();
				expect(getComputedStyle(emote.element()).display).toBe("inline-block");
				await expect
					.element(screen.getByText("Emote removed", { exact: true }))
					.toBeInTheDocument();
				await expect
					.element(
						screen.getByText("gg :splat_party: Emote removed", {
							exact: true,
						}),
					)
					.toBeInTheDocument();
			});

			test("staff copy a custom emote's id by clicking it", async () => {
				currentUser.id = ALICE.id;
				currentUser.roles = ["STAFF"];
				const writeText = vi
					.spyOn(navigator.clipboard, "writeText")
					.mockResolvedValue();
				const screen = await renderChat([
					createMessage({
						contents: "gg <emote-5>",
						customEmotes: [{ ...OWN_EMOTES[0], removed: false }],
					}),
				]);

				await screen.getByRole("button", { name: "Copy emote id 5" }).click();

				expect(writeText).toHaveBeenCalledWith("5");
			});
		});

		test("renders emoji tokens as emojis, in messages and reply snippets", async () => {
			const screen = await renderChat([
				createMessage({ contents: "gg <emoji-1f44d><emoji-2764-fe0f>" }),
				createMessage({
					id: 2,
					publicId: "reply",
					contents: "<reply-1> <emoji-1f602>",
				}),
			]);

			await expect
				.element(screen.getByText("😂", { exact: true }))
				.toBeInTheDocument();
			expect(screen.getByText("👍", { exact: true }).elements()).toHaveLength(
				1,
			);
			expect(screen.getByText("❤️", { exact: true }).elements()).toHaveLength(1);
			// the message and the reply snippet
			expect(
				screen.getByText("gg 👍❤️", { exact: true }).elements(),
			).toHaveLength(2);
		});
	});

	test("focuses the message box itself on a tap just beside it, so iOS doesn't scroll the page to it", async () => {
		const screen = await renderChat([createMessage()]);
		const form = composerOf(screen).element().closest("form")!;
		const touchEnd = new Event("touchend", { bubbles: true, cancelable: true });

		form.dispatchEvent(touchEnd);

		expect(touchEnd.defaultPrevented).toBe(true);
		expect(document.activeElement).toBe(composerOf(screen).element());
	});

	test("leaves a tap on the send button to the browser", async () => {
		const screen = await renderChat([createMessage()]);
		await composerOf(screen).click();
		await userEvent.keyboard("hello");
		const touchEnd = new Event("touchend", { bubbles: true, cancelable: true });

		screen.getByTestId("chat-submit-button").element().dispatchEvent(touchEnd);

		expect(touchEnd.defaultPrevented).toBe(false);
	});

	describe("mentions", () => {
		const BOB = { ...ALICE, id: 2, username: "Bob" };
		const CAROL = { ...ALICE, id: 3, username: "Carol" };

		const renderComposer = async () => {
			const onSend = vi.fn();
			const screen = await renderChat([createMessage()], {
				onSend,
				mentionableUsers: [BOB, CAROL],
			});
			const composer = composerOf(screen);
			await composer.click();

			return { screen, composer, onSend };
		};

		test("renders mention tokens as the mentioned users' names", async () => {
			const screen = await renderChat(
				[createMessage({ contents: "gg <mention-2> and <mention-99>" })],
				{ mentionableUsers: [BOB] },
			);

			await expect.element(screen.getByText("@Bob")).toBeInTheDocument();
			await expect
				.element(screen.getByText("@unknown user"))
				.toBeInTheDocument();
		});

		test("picks a suggestion with the keyboard and sends it as a token", async () => {
			const { screen, composer, onSend } = await renderComposer();

			await userEvent.keyboard("hi @ca");
			await expect
				.element(screen.getByRole("option", { name: "Carol" }))
				.toBeVisible();
			await userEvent.keyboard("{Enter}");
			await expect.poll(() => draftOf(composer)).toBe("hi @Carol ");

			await userEvent.keyboard("gg{Enter}");
			expect(onSend).toHaveBeenCalledWith({
				publicId: expect.any(String),
				contents: "hi <mention-3> gg",
			});
		});

		test("suggests the room's users and message authors, the arrow keys moving through them", async () => {
			const { screen } = await renderComposer();

			await userEvent.keyboard("@");
			expect(
				screen
					.getByRole("option")
					.elements()
					.map((option) => option.textContent),
			).toEqual(["Bob", "Carol", "Alice"]);

			await userEvent.keyboard("{ArrowDown}");
			await expect
				.element(screen.getByRole("option", { name: "Carol" }))
				.toHaveAttribute("aria-selected", "true");
		});

		test("sends the picked one of two users sharing a name", async () => {
			const otherBob = { ...BOB, id: 5 };
			const onSend = vi.fn();
			const screen = await renderChat([], {
				onSend,
				mentionableUsers: [BOB, otherBob],
			});
			await composerOf(screen).click();

			await userEvent.keyboard("@bo");
			await expect.element(screen.getByRole("listbox")).toBeVisible();
			await userEvent.keyboard("{ArrowDown}{Enter}");
			await userEvent.keyboard("and @bo{Enter}{Enter}");

			expect(onSend).toHaveBeenCalledWith({
				publicId: expect.any(String),
				contents: "<mention-5> and <mention-2>",
			});
		});

		test("holds back mentioning the same user again while on cooldown, telling how long", async () => {
			const dave = { ...ALICE, id: 7, username: "Dave" };
			const onSend = vi.fn();
			const screen = await renderChat([], {
				onSend,
				mentionableUsers: [dave],
			});
			const composer = composerOf(screen);
			await composer.fill("@Dave hi");
			await userEvent.keyboard("{Enter}");
			expect(onSend).toHaveBeenCalledTimes(1);

			await composer.fill("@Dave again");
			await expect
				.element(screen.getByRole("status"))
				.toHaveTextContent(/You can mention Dave again in \d+s/);
			await expect
				.element(screen.getByTestId("chat-submit-button"))
				.toBeDisabled();
			await userEvent.keyboard("{Enter}");
			expect(onSend).toHaveBeenCalledTimes(1);

			await composer.fill("no mention");
			await userEvent.keyboard("{Enter}");
			expect(onSend).toHaveBeenCalledTimes(2);
		});

		test("closes the suggestions on escape", async () => {
			const { screen } = await renderComposer();

			await userEvent.keyboard("@");
			await expect.element(screen.getByRole("listbox")).toBeVisible();

			await userEvent.keyboard("{Escape}");
			expect(screen.getByRole("option").elements()).toHaveLength(0);
		});

		test("picks a suggestion by clicking it", async () => {
			const { screen, composer } = await renderComposer();

			await userEvent.keyboard("@b");
			await screen.getByRole("option", { name: "Bob" }).click();

			await expect.poll(() => draftOf(composer)).toBe("@Bob ");
			await expect.element(composer).toHaveFocus();
		});

		test("pressing a suggestion leaves the focus, and a phone's keyboard, in the composer", async () => {
			const { screen } = await renderComposer();

			await userEvent.keyboard("@b");
			const option = screen.getByRole("option", { name: "Bob" });
			await expect.element(option).toBeVisible();
			// iOS moves the focus on the mouse events after a tap, whatever was done with the pointer ones
			const mouseDown = new MouseEvent("mousedown", {
				bubbles: true,
				cancelable: true,
			});
			option.element().dispatchEvent(mouseDown);

			expect(mouseDown.defaultPrevented).toBe(true);
		});
	});

	describe("tokens in the chat box", () => {
		const BOB = { ...ALICE, id: 2, username: "Bob" };
		const CAROL = { ...ALICE, id: 3, username: "Carol" };

		const renderComposer = async (
			options: Parameters<typeof renderChat>[2] = {},
		) => {
			const onSend = vi.fn();
			const screen = await renderChat(
				[],
				{ onSend, mentionableUsers: [BOB, CAROL] },
				options,
			);
			const composer = composerOf(screen);
			await composer.click();

			return { screen, composer, onSend };
		};

		const clipboardEvent = (
			type: "copy" | "paste",
			data: Record<string, string> = {},
		) => {
			const clipboardData = new DataTransfer();
			for (const [format, value] of Object.entries(data)) {
				clipboardData.setData(format, value);
			}
			return {
				event: new ClipboardEvent(type, {
					clipboardData,
					bubbles: true,
					cancelable: true,
				}),
				clipboardData,
			};
		};

		test("shows a picked mention as a ping", async () => {
			const { composer } = await renderComposer();

			await userEvent.keyboard("hi @ca{Enter}");

			await expect
				.element(composer.getByRole("button", { name: "@Carol" }))
				.toBeVisible();
			expect(
				composer.element().querySelector(`.${styles.mention}`),
			).not.toBeNull();
		});

		test("turns a typed name into a ping once the name is closed", async () => {
			const { composer, onSend } = await renderComposer();

			await userEvent.keyboard("hi @carol");
			expect(composer.getByRole("button").elements()).toHaveLength(0);

			await userEvent.keyboard(", gg");
			await expect
				.element(composer.getByRole("button", { name: "@Carol" }))
				.toBeVisible();
			await expect.poll(() => draftOf(composer)).toBe("hi @Carol, gg");

			await userEvent.keyboard("{Enter}");
			expect(onSend).toHaveBeenCalledWith({
				publicId: expect.any(String),
				contents: "hi <mention-3>, gg",
			});
		});

		test("wraps a ping of a long name instead of overflowing the box", async () => {
			const longName = {
				...ALICE,
				id: 9,
				username: "Maximum length custom name!!!!!!",
			};
			const screen = await renderChat([], { mentionableUsers: [longName] });
			const composer = composerOf(screen);
			// as narrow as the chat sidebar
			composer.element().closest("section")!.parentElement!.style.width =
				"280px";
			await composer.click();

			await userEvent.keyboard("gg @max{Enter}nice one");
			await expect
				.element(
					composer.getByRole("button", { name: `@${longName.username}` }),
				)
				.toBeVisible();

			const input = composer.element();
			expect(input.scrollWidth).toBeLessThanOrEqual(input.clientWidth);
		});

		test("backspace deletes a ping as a whole", async () => {
			const { composer, onSend } = await renderComposer();

			await userEvent.keyboard("hi @bo{Enter}");
			await expect.poll(() => draftOf(composer)).toBe("hi @Bob ");

			await userEvent.keyboard("{Backspace}{Backspace}");
			await expect.poll(() => draftOf(composer)).toBe("hi ");

			await userEvent.keyboard("all{Enter}");
			expect(onSend).toHaveBeenCalledWith({
				publicId: expect.any(String),
				contents: "hi all",
			});
		});

		test("clicking a ping in the box opens the user's card", async () => {
			const { screen, composer } = await renderComposer({
				userCards: [userCardData(BOB)],
			});

			await userEvent.keyboard("@bo{Enter}");
			await composer.getByRole("button", { name: "@Bob" }).click();

			await expect
				.element(screen.getByRole("dialog").getByText("Bio of Bob"))
				.toBeVisible();
		});

		test("undo takes back picking a suggestion, redo brings it back", async () => {
			const { composer } = await renderComposer();

			await userEvent.keyboard("hi @ca{Enter}");
			await expect.poll(() => draftOf(composer)).toBe("hi @Carol ");

			await userEvent.keyboard("{Control>}z{/Control}");
			await expect.poll(() => draftOf(composer)).toBe("hi @ca");

			await userEvent.keyboard("{Control>}{Shift>}z{/Shift}{/Control}");
			await expect.poll(() => draftOf(composer)).toBe("hi @Carol ");
			await expect
				.element(composer.getByRole("button", { name: "@Carol" }))
				.toBeVisible();
		});

		test("pastes plain text, turning names and shortcodes into pings and emotes", async () => {
			const { composer, onSend } = await renderComposer();
			await userEvent.keyboard("x ");

			const { event } = clipboardEvent("paste", {
				"text/plain": "@Bob uses :splattershot:",
				"text/html": "<b>@Bob</b> uses :splattershot:",
			});
			composer.element().dispatchEvent(event);

			await expect
				.element(composer.getByRole("button", { name: "@Bob" }))
				.toBeVisible();
			await expect
				.element(composer.getByRole("img", { name: ":splattershot:" }))
				.toBeVisible();
			expect(composer.element().querySelector("b")).toBeNull();

			await userEvent.keyboard("{Enter}");
			expect(onSend).toHaveBeenCalledWith({
				publicId: expect.any(String),
				contents: "x <mention-2> uses <emote-weapon-40>",
			});
		});

		test("copies pings and emotes as the text they were typed as", async () => {
			const { composer } = await renderComposer();
			await userEvent.keyboard("hi @ca{Enter}with :splatters{Enter}");
			await expect
				.element(composer.getByRole("img", { name: ":splattershot:" }))
				.toBeVisible();

			document.getSelection()!.selectAllChildren(composer.element());
			const { event, clipboardData } = clipboardEvent("copy");
			composer.element().dispatchEvent(event);

			expect(clipboardData.getData("text/plain")).toBe(
				"hi @Carol with :splattershot: ",
			);
		});

		test("stops typing at the length limit, a ping counting as one character", async () => {
			const { composer, onSend } = await renderComposer();

			await userEvent.keyboard("@bo{Enter}");
			await userEvent.keyboard("a".repeat(197));
			await userEvent.keyboard("bc");
			await expect
				.poll(() => draftOf(composer))
				.toBe(`@Bob ${"a".repeat(197)}b`);

			await userEvent.keyboard("{Enter}");
			expect(onSend).toHaveBeenCalledWith({
				publicId: expect.any(String),
				contents: `<mention-2> ${"a".repeat(197)}b`,
			});
		});
	});

	describe("mini profiles", () => {
		const BOB = { ...ALICE, id: 2, username: "Bob" };

		test("clicking a ping opens the mentioned user's card", async () => {
			const screen = await renderChat(
				[createMessage({ contents: "gg <mention-2>" })],
				{ mentionableUsers: [BOB] },
				{ userCards: [userCardData(BOB)] },
			);

			await screen.getByRole("button", { name: "@Bob" }).click();

			await expect
				.element(screen.getByRole("dialog").getByText("Bio of Bob"))
				.toBeVisible();
		});

		test("the author's avatar and name open their card, fetched once for both", async () => {
			const onUserCardLoad = vi.fn();
			const screen = await renderChat(
				[createMessage()],
				{},
				{ userCards: [userCardData(ALICE)], onUserCardLoad },
			);

			await screen.getByRole("button", { name: "Alice" }).first().click();
			await expect
				.element(screen.getByRole("dialog").getByText("Bio of Alice"))
				.toBeVisible();
			await userEvent.keyboard("{Escape}");
			await expect
				.element(screen.getByText("Bio of Alice"))
				.not.toBeInTheDocument();

			await screen.getByRole("button", { name: "Alice" }).last().click();
			await expect
				.element(screen.getByRole("dialog").getByText("Bio of Alice"))
				.toBeVisible();
			expect(onUserCardLoad).toHaveBeenCalledTimes(1);
		});

		test("the avatar shows the room's note sentiment until the card brings a fresher one", async () => {
			const screen = await renderChat(
				[createMessage()],
				{ noteSentimentByUserId: { [ALICE.id]: "NEGATIVE" } },
				{
					userCards: [
						userCardData(ALICE, {
							privateNote: {
								text: "nice",
								sentiment: "POSITIVE",
								updatedAt: Temporal.Instant.from("2023-11-14T22:13:20Z"),
							},
						}),
					],
				},
			);
			const avatarTrigger = screen
				.getByRole("button", { name: "Alice" })
				.first();
			await expect
				.element(
					avatarTrigger.element().querySelector<HTMLElement>("[aria-hidden]"),
				)
				.toHaveClass(avatarStyles.negative);

			await avatarTrigger.click();
			await expect.element(screen.getByRole("dialog")).toBeVisible();

			await expect
				.element(
					screen
						.getByRole("button", { name: "Alice" })
						.first()
						.element()
						.querySelector<HTMLElement>("[aria-hidden]"),
				)
				.toHaveClass(avatarStyles.positive);
		});
	});

	test("renders a splatnet room link with its QR code", async () => {
		const url = "https://s.nintendo.com/av5ja/lobby";
		const screen = await renderChat([
			createMessage({ contents: `join here ${url} thanks` }),
		]);

		const link = screen.getByRole("link", { name: url });
		await expect.element(link).toHaveAttribute("href", url);
		await expect.element(link).toHaveAttribute("target", "_blank");
		await expect
			.element(link)
			.toHaveAttribute("rel", "noopener noreferrer nofollow ugc");
		await expect
			.element(document.querySelector<SVGElement>(`.${styles.roomQrCode}`))
			.toBeInTheDocument();
		expect(
			screen.getByTestId("chat-message-row").element().textContent,
		).toContain("join here");
	});

	test("renders a message's line breaks", async () => {
		const screen = await renderChat([
			createMessage({ contents: "first line\nsecond line" }),
		]);

		const contents = screen.getByText("first line", { exact: false });
		await expect.element(contents).toBeInTheDocument();
		const element = contents.element();
		const lineHeight = Number.parseFloat(getComputedStyle(element).lineHeight);
		expect(element.getBoundingClientRect().height).toBeCloseTo(
			2 * lineHeight,
			0,
		);
	});

	test("renders an external link that opens in a new tab", async () => {
		const url = "https://example.com/guide?a=1";
		const screen = await renderChat([
			createMessage({ contents: `read ${url}.` }),
		]);

		const link = screen.getByRole("link", { name: url });
		await expect.element(link).toHaveAttribute("href", url);
		await expect.element(link).toHaveAttribute("target", "_blank");
		await expect
			.element(link)
			.toHaveAttribute("rel", "noopener noreferrer nofollow ugc");
	});

	test("renders a same-site link as a page pill that navigates in the app", async () => {
		const url = `${Config.siteDomain}/builds/splattershot`;
		const screen = await renderChat(
			[createMessage({ contents: `our builds ${url}, check them` })],
			{},
			{ extraRoutes: [{ path: "/builds/*", element: <h1>Builds page</h1> }] },
		);

		const pill = screen.getByRole("link", { name: "Builds splattershot" });
		await expect.element(pill).toHaveAttribute("href", "/builds/splattershot");
		await expect.element(pill).not.toHaveAttribute("target");
		await expect.element(pill).toHaveAttribute("title", url);

		await pill.click();

		await expect
			.element(screen.getByRole("heading", { name: "Builds page" }))
			.toBeInTheDocument();
	});

	describe("link embeds", () => {
		const serveEmbed = (
			embed: LinkEmbedData | null,
			{ onLoad, until }: { onLoad?: () => void; until?: Promise<void> } = {},
		) => {
			chatQueriesServer.linkEmbed = async () => {
				onLoad?.();
				await until;
				return embed;
			};
		};

		const MATCH_EMBED: LinkEmbedData = {
			type: "tournamentMatch",
			tournamentName: "Squid Sprint 18",
			logoUrl: "",
			roundName: "WR2",
			bracketName: "Main bracket",
			status: "ONGOING",
			teams: [
				{ name: "Moonlit Tide", logoUrl: null, score: 2, isWinner: true },
				{ name: "Kraken Crew", logoUrl: null, score: 1, isWinner: false },
			],
		};

		test("a tournament match link gets a card with a header, the scoreboard and a footer link", async () => {
			serveEmbed(MATCH_EMBED);
			const screen = await renderChat(
				[
					createMessage({
						contents: `score? ${Config.siteDomain}/to/1/matches/2`,
					}),
				],
				{},
			);

			const embeds = screen.getByTestId("chat-link-embeds");
			await expect
				.element(embeds.getByRole("link", { name: "Squid Sprint 18" }))
				.toHaveAttribute("href", "/to/1/matches/2");
			await expect.element(embeds).toHaveTextContent("WR2 · Main bracket");
			await expect
				.element(embeds.getByRole("listitem").first())
				.toHaveTextContent("Moonlit Tide2");
			await expect
				.element(embeds.getByRole("listitem").last())
				.toHaveTextContent("Kraken Crew1");
			await expect.element(embeds).toHaveTextContent("In progress");
			await expect
				.element(embeds.getByRole("link", { name: "Open match" }))
				.toHaveAttribute("href", "/to/1/matches/2");
		});

		test.each([
			{ why: "bare link", path: "/to/41", expected: "/to/41/info" },
			{
				why: "link to one of its pages",
				path: "/to/42/join?code=abc",
				expected: "/to/42/join?code=abc",
			},
		])(
			"a tournament card's title leads where the link does ($why)",
			async ({ path, expected }) => {
				serveEmbed({
					type: "tournament",
					name: "Squid Sprint 19",
					logoUrl: "/static-assets/img/logo.png",
					startsAt: Temporal.Instant.fromEpochMilliseconds(
						1_900_000_000 * 1000,
					),
					teamsCount: 12,
					status: "UPCOMING",
				});
				const screen = await renderChat(
					[createMessage({ contents: `join ${Config.siteDomain}${path}` })],
					{},
				);

				await expect
					.element(
						screen
							.getByTestId("chat-link-embeds")
							.getByRole("link", { name: "Squid Sprint 19" }),
					)
					.toHaveAttribute("href", expected);
			},
		);

		test("a match card takes the same space loading as loaded", async () => {
			let finishLoading = () => {};
			const until = new Promise<void>((resolve) => {
				finishLoading = resolve;
			});
			serveEmbed(MATCH_EMBED, { until });
			const screen = await renderChat(
				[createMessage({ contents: `${Config.siteDomain}/to/3/matches/4` })],
				{},
			);

			const embeds = screen.getByTestId("chat-link-embeds");
			await expect.element(embeds).toBeInTheDocument();
			const loadingHeight = embeds.element().getBoundingClientRect().height;

			finishLoading();

			await expect
				.element(screen.getByRole("link", { name: "Open match" }))
				.toBeVisible();
			expect(embeds.element().getBoundingClientRect().height).toBe(
				loadingHeight,
			);
		});

		test("a team card lists its first members and how many more there are", async () => {
			const members = Array.from({ length: 10 }, (_, idx) => ({
				id: idx + 1,
				username: `Member ${idx + 1}`,
				customUrl: null,
				avatar: null,
			}));
			serveEmbed({
				type: "team",
				name: "Team Olive",
				avatarUrl: null,
				members,
			});
			const screen = await renderChat(
				[createMessage({ contents: `${Config.siteDomain}/t/team-olive` })],
				{},
			);

			const embeds = screen.getByTestId("chat-link-embeds");
			await expect.element(embeds.getByText("10 members")).toBeVisible();
			await expect.element(embeds.getByText("Member 8")).toBeVisible();
			await expect.element(embeds.getByText("+2 more")).toBeVisible();
			expect(embeds.getByText("Member 9").elements()).toHaveLength(0);
		});

		test("a user link's card opens their mini profile from its footer", async () => {
			const bob = userCardData({ id: 2, username: "Bob" });
			serveEmbed({ type: "user", card: bob });
			const screen = await renderChat(
				[createMessage({ contents: `ask ${Config.siteDomain}/u/bob` })],
				{},
				{ userCards: [bob] },
			);

			const embeds = screen.getByTestId("chat-link-embeds");
			await expect.element(embeds.getByText("Bio of Bob")).toBeVisible();
			await expect
				.element(embeds.getByRole("link", { name: "Profile" }))
				.toHaveAttribute("href", "/u/bob");

			await embeds.getByRole("button", { name: "Profile card" }).click();

			await expect
				.element(screen.getByRole("dialog").getByText("Bio of Bob"))
				.toBeVisible();
		});

		test("an analyzer link gets a build card without loading anything", async () => {
			const onLoad = vi.fn();
			const path =
				"/analyzer?weapon=40&build=CB,ISM,ISM,SSU,NS,SSU,SSU,ISM,SJ,QR,QR,RSU";
			serveEmbed(null, { onLoad });
			const screen = await renderChat(
				[createMessage({ contents: `${Config.siteDomain}${path}` })],
				{},
			);

			const embeds = screen.getByTestId("chat-link-embeds");
			await expect
				.element(embeds.getByRole("link", { name: "Splattershot" }))
				.toBeVisible();
			await expect
				.element(embeds.getByRole("img", { name: "Comeback" }))
				.toBeInTheDocument();
			await expect
				.element(embeds.getByRole("link", { name: "Open in analyzer" }))
				.toHaveAttribute("href", path);
			expect(onLoad).not.toHaveBeenCalled();
		});

		test("the chat box says only the first two links get embedded once it holds more", async () => {
			const screen = await renderChat([createMessage()]);
			const composer = composerOf(screen);
			const notice = screen.getByTestId("chat-embed-limit-notice");

			await composer.fill(
				`${Config.siteDomain}/u/a ${Config.siteDomain}/u/a/builds ${Config.siteDomain}/to/1`,
			);
			await expect.element(notice).not.toBeInTheDocument();

			await composer.fill(
				`${Config.siteDomain}/u/a ${Config.siteDomain}/to/1 ${Config.siteDomain}/badges/2`,
			);
			await expect
				.element(notice)
				.toHaveTextContent("Only the first 2 links will be embedded");
		});

		test("a link with nothing to show gets no card", async () => {
			const onLoad = vi.fn();
			serveEmbed(null, { onLoad });
			const screen = await renderChat(
				[createMessage({ contents: `${Config.siteDomain}/to/404` })],
				{},
			);

			await expect.poll(() => onLoad).toHaveBeenCalled();
			await expect
				.element(screen.getByTestId("chat-link-embeds"))
				.toBeEmptyDOMElement();
		});
	});

	test("renders a deleted account's message with a fallback name", async () => {
		const screen = await renderChat([
			createMessage({ authorUserId: null, author: null, contents: "Ghost" }),
		]);

		await expect.element(screen.getByText("Ghost")).toBeInTheDocument();
		await expect.element(screen.getByText("???")).toBeInTheDocument();
	});

	test("scrolls to the bottom on initial load", async () => {
		const { screen } = await renderChatWithControls(manyMessages(50));

		const log = screen.getByRole("log");
		await expect.element(log).toBeInTheDocument();

		await vi.waitFor(() => {
			const element = log.element() as HTMLElement;
			expect(element.scrollHeight).toBeGreaterThan(element.clientHeight);
			expect(isScrolledToBottom(element)).toBe(true);
		});
	});

	test("a long log mounted while hidden lays out its rows once shown", async () => {
		const screen = await render(() => (
			<div data-testid="chat-wrapper" style={{ display: "none" }}>
				<Chat messages={manyMessages(400)} onSend={() => {}} />
			</div>
		));

		const log = screen.getByRole("log", { includeHidden: true });
		await expect.element(log).toBeInTheDocument();

		const wrapper = screen.getByTestId("chat-wrapper").element() as HTMLElement;
		wrapper.style.display = "block";
		wrapper.style.width = "400px";

		await vi.waitFor(() => {
			const element = log.element() as HTMLElement;
			expect(element.scrollHeight).toBeGreaterThan(element.clientHeight);
			expect(isScrolledToBottom(element)).toBe(true);
		});
		expect(
			screen.getByTestId("chat-message-row").elements().length,
		).toBeLessThan(50);
	});

	test("a log hidden and shown again keeps its row sizes", async () => {
		const screen = await render(() => (
			<div data-testid="chat-wrapper" style={{ width: "400px" }}>
				<Chat messages={manyMessages(400)} onSend={() => {}} />
			</div>
		));

		const log = screen.getByRole("log", { includeHidden: true });
		await vi.waitFor(() => {
			expect(isScrolledToBottom(log.element() as HTMLElement)).toBe(true);
		});
		const scrollHeightBefore = (log.element() as HTMLElement).scrollHeight;

		const wrapper = screen.getByTestId("chat-wrapper").element() as HTMLElement;
		wrapper.style.display = "none";
		await wait(100);

		expect(
			screen.getByTestId("chat-message-row").elements().length,
		).toBeLessThan(50);

		wrapper.style.display = "block";

		await vi.waitFor(() => {
			const element = log.element() as HTMLElement;
			expect(element.scrollHeight).toBe(scrollHeightBefore);
			expect(isScrolledToBottom(element)).toBe(true);
		});
	});

	test("stays at the bottom when the log gets shorter, e.g. a mobile keyboard opening", async () => {
		const { screen } = await renderChatWithControls(manyMessages(50));

		const log = screen.getByRole("log").element() as HTMLElement;
		await vi.waitFor(() => {
			expect(isScrolledToBottom(log)).toBe(true);
		});

		log.style.height = "120px";

		await vi.waitFor(() => {
			expect(log.clientHeight).toBeLessThanOrEqual(120);
			expect(isScrolledToBottom(log)).toBe(true);
		});
	});

	test("auto scrolls when a new message arrives while at the bottom", async () => {
		const { screen, controls } = await renderChatWithControls(manyMessages(50));

		const log = screen.getByRole("log");
		await vi.waitFor(() => {
			expect(isScrolledToBottom(log.element() as HTMLElement)).toBe(true);
		});

		controls.addMessage(
			createMessage({
				id: 51,
				publicId: "publicid-new",
				contents:
					"A brand new message that is long enough to wrap onto multiple lines in the chat window",
			}),
		);

		await expect
			.element(screen.getByText(/A brand new message/))
			.toBeInTheDocument();
		await vi.waitFor(() => {
			expect(isScrolledToBottom(log.element() as HTMLElement)).toBe(true);
		});
	});

	test("does not auto scroll when scrolled up, shows the new messages button instead", async () => {
		const { screen, controls } = await renderChatWithControls(manyMessages(50));

		const log = screen.getByRole("log");
		await vi.waitFor(() => {
			expect(isScrolledToBottom(log.element() as HTMLElement)).toBe(true);
		});

		const element = log.element() as HTMLElement;
		element.dispatchEvent(new WheelEvent("wheel", { deltaY: -100 }));
		element.scrollTop = 0;
		element.dispatchEvent(new Event("scroll"));
		await vi.waitFor(() => {
			expect(element.scrollTop).toBe(0);
		});

		controls.addMessage(
			createMessage({
				id: 51,
				publicId: "publicid-new",
				contents: "While away",
			}),
		);

		await expect.element(screen.getByText("New messages")).toBeInTheDocument();
		expect(isScrolledToBottom(element)).toBe(false);

		await screen.getByText("New messages").click();

		await vi.waitFor(() => {
			expect(isScrolledToBottom(element)).toBe(true);
		});
		await expect
			.element(screen.getByText("New messages"))
			.not.toBeInTheDocument();
	});

	test("the new messages bar jumps back to the first unread message when it is below the view", async () => {
		const { screen, log, divider } = await renderScrolledAwayFromUnread(-2000);

		await screen.getByRole("button", { name: "New messages" }).click();

		await vi.waitFor(() => {
			const dividerTop = distanceFromLogTop(divider.element(), log);
			expect(dividerTop).toBeGreaterThanOrEqual(0);
			expect(dividerTop).toBeLessThan(log.clientHeight / 2);
		});
		await expect
			.element(screen.getByTestId("chat-new-messages-bar"))
			.not.toBeInTheDocument();
	});

	test("marking read from the new messages bar hides the bar and the divider", async () => {
		const onMarkRead = vi.fn();
		const { screen } = await renderScrolledAwayFromUnread(-2000, {
			onMarkRead,
		});

		await screen.getByRole("button", { name: "Mark as read" }).click();

		expect(onMarkRead).toHaveBeenCalledOnce();
		await expect
			.element(screen.getByTestId("chat-new-messages-bar"))
			.not.toBeInTheDocument();
		await expect
			.element(screen.getByTestId("chat-unread-divider"))
			.not.toBeInTheDocument();
	});

	test("marking read keeps the messages in view in place when the divider above them goes away", async () => {
		const { screen, log, divider } = await renderScrolledAwayFromUnread(60);
		expect(distanceFromLogTop(divider.element(), log)).toBeLessThan(0);

		const topRow = [
			...log.querySelectorAll('[data-testid="chat-message-row"]'),
		].find((row) => distanceFromLogTop(row, log) >= 0);
		const topText = /Message \d+/.exec(topRow?.textContent ?? "")?.[0];
		if (!topText) throw new Error("no message row in view");
		const topMessage = screen.getByText(topText, { exact: true });
		const topBefore = distanceFromLogTop(topMessage.element(), log);

		await screen.getByRole("button", { name: "Mark as read" }).click();
		await expect
			.element(screen.getByTestId("chat-unread-divider"))
			.not.toBeInTheDocument();
		await wait(100);

		expect(distanceFromLogTop(topMessage.element(), log)).toBeCloseTo(
			topBefore,
			0,
		);
	});

	test("opens at the unread divider when the unread messages don't fit on screen", async () => {
		const screen = await renderChat(manyMessages(100), {
			firstUnreadMessageId: 31,
		});

		const divider = screen.getByTestId("chat-unread-divider");
		await expect.element(divider).toBeInTheDocument();

		const log = screen.getByRole("log").element() as HTMLElement;
		await vi.waitFor(() => {
			const dividerTop =
				divider.element().getBoundingClientRect().top -
				log.getBoundingClientRect().top;
			expect(dividerTop).toBeGreaterThanOrEqual(0);
			expect(dividerTop).toBeLessThan(log.clientHeight / 2);
		});
		expect(isScrolledToBottom(log)).toBe(false);
		await expect
			.element(screen.getByText("Message 31", { exact: true }))
			.toBeInTheDocument();
	});

	test("the unread divider takes its own space above the first unread message", async () => {
		const screen = await renderChat(manyMessages(3), {
			firstUnreadMessageId: 2,
		});

		await expect
			.element(screen.getByRole("separator", { name: "New messages" }))
			.toBeInTheDocument();
		const divider = screen.getByTestId("chat-unread-divider");
		await expect.element(divider).toHaveTextContent("New");
		const dividerElement = divider.element() as HTMLElement;
		const message = dividerElement.nextElementSibling as HTMLElement;
		expect(dividerElement.getBoundingClientRect().bottom).toBeLessThanOrEqual(
			message.getBoundingClientRect().top,
		);
	});

	test.each([
		{ why: "after another author", authorUserId: 2 },
		{ why: "inside a batch", authorUserId: ALICE.id },
	])(
		"the unread divider sits centered between the messages $why",
		async ({ authorUserId }) => {
			const bob: ChatMessageAuthor = { ...ALICE, id: 2, username: "Bob" };
			const screen = await renderChat(
				[
					createMessage({ id: 1, publicId: "p1", contents: "read" }),
					createMessage({
						id: 2,
						publicId: "p2",
						authorUserId,
						author: authorUserId === bob.id ? bob : ALICE,
						contents: "unread",
					}),
				],
				{ firstUnreadMessageId: 2 },
			);

			const divider = screen.getByTestId("chat-unread-divider");
			await expect.element(divider).toBeInTheDocument();

			await vi.waitFor(() => {
				const dividerElement = divider.element() as HTMLElement;
				const row = dividerElement.parentElement as HTMLElement;
				const previousRow = row.previousElementSibling as HTMLElement;
				const message = dividerElement.nextElementSibling as HTMLElement;
				const dividerRect = dividerElement.getBoundingClientRect();

				const spaceAbove =
					dividerRect.top - previousRow.getBoundingClientRect().bottom;
				const spaceBelow =
					message.getBoundingClientRect().top - dividerRect.bottom;
				expect(spaceAbove).toBeGreaterThan(0);
				expect(spaceAbove).toBeCloseTo(spaceBelow, 0);
			});
		},
	);

	test("the unread divider leaves the batch it lands in whole", async () => {
		const screen = await renderChat(
			[
				createMessage({ id: 1, publicId: "p1", contents: "read" }),
				createMessage({
					id: 2,
					publicId: "p2",
					contents: "unread",
					createdAt: Temporal.Instant.fromEpochMilliseconds(1700000060 * 1000),
				}),
			],
			{ firstUnreadMessageId: 2 },
		);

		await expect.element(screen.getByText("unread")).toBeInTheDocument();
		expect(screen.getByText("Alice", { exact: true }).elements()).toHaveLength(
			1,
		);
	});

	test("batches a chain of messages from one user, a long pause starting a new batch", async () => {
		const bob: ChatMessageAuthor = { ...ALICE, id: 2, username: "Bob" };
		const screen = await renderChat([
			createMessage({ id: 1, publicId: "p1", contents: "first" }),
			createMessage({
				id: 2,
				publicId: "p2",
				contents: "second",
				createdAt: Temporal.Instant.fromEpochMilliseconds(1700000060 * 1000),
			}),
			createMessage({
				id: 3,
				publicId: "p3",
				contents: "after a pause",
				createdAt: Temporal.Instant.fromEpochMilliseconds(1700000400 * 1000),
			}),
			createMessage({
				id: 4,
				publicId: "p4",
				authorUserId: 2,
				author: bob,
				contents: "someone else",
				createdAt: Temporal.Instant.fromEpochMilliseconds(1700000420 * 1000),
			}),
		]);

		await expect.element(screen.getByText("someone else")).toBeInTheDocument();
		expect(screen.getByText("Alice", { exact: true }).elements()).toHaveLength(
			2,
		);
		expect(screen.getByText("Bob", { exact: true }).elements()).toHaveLength(1);
	});

	test("stays at the end with the divider in view when the unread messages fit on screen", async () => {
		const screen = await renderChat(manyMessages(100), {
			firstUnreadMessageId: 99,
		});

		await expect
			.element(screen.getByTestId("chat-unread-divider"))
			.toBeInTheDocument();
		const log = screen.getByRole("log").element() as HTMLElement;
		await vi.waitFor(() => {
			expect(isScrolledToBottom(log)).toBe(true);
		});
	});

	test("shows no new messages button in a log short enough to show every message", async () => {
		const { screen, controls } = await renderChatWithControls(manyMessages(2), {
			firstUnreadMessageId: 1,
		});

		await expect
			.element(screen.getByTestId("chat-unread-divider"))
			.toBeInTheDocument();

		controls.addMessage(
			createMessage({ id: 3, publicId: "publicid-new", contents: "Arrived" }),
		);

		await expect.element(screen.getByText("Arrived")).toBeInTheDocument();
		await wait(100);
		await expect
			.element(screen.getByRole("button", { name: "New messages" }))
			.not.toBeInTheDocument();
	});

	test("shows no new messages button after jumping to a message in a short log", async () => {
		const bob: ChatMessageAuthor = { ...ALICE, id: 2, username: "Bob" };
		const { screen, controls } = await renderChatWithControls([
			createMessage({ id: 1, publicId: "p1", contents: "who is hosting?" }),
			createMessage({
				id: 2,
				publicId: "p2",
				authorUserId: 2,
				author: bob,
				contents: "<reply-1> me",
			}),
		]);

		await screen.getByRole("button", { name: /@Alice/ }).click();
		controls.addMessage(
			createMessage({ id: 3, publicId: "publicid-new", contents: "Arrived" }),
		);

		await expect.element(screen.getByText("Arrived")).toBeInTheDocument();
		await wait(100);
		await expect
			.element(screen.getByRole("button", { name: "New messages" }))
			.not.toBeInTheDocument();
	});

	test("scrolling up through rows not measured yet keeps the rows in view in place", async () => {
		const { screen } = await renderChatWithControls(
			Array.from({ length: 300 }, (_, i) =>
				createMessage({
					id: i + 1,
					publicId: `publicid-${i + 1}`,
					contents: [`Message ${i + 1}`, ...Array(i % 4).fill("more")].join(
						"\n",
					),
				}),
			),
		);

		const log = screen.getByRole("log").element() as HTMLElement;
		await vi.waitFor(() => {
			expect(isScrolledToBottom(log)).toBe(true);
		});

		for (let step = 0; step < 10; step++) {
			const topRow = screen
				.getByTestId("chat-message-row")
				.elements()
				.find(
					(row) =>
						row.getBoundingClientRect().bottom >
						log.getBoundingClientRect().top,
				)!;
			const distanceBefore = distanceFromLogTop(topRow, log);

			scrollLogAsUser(log, log.scrollTop - 150);
			await wait(50);

			expect(
				Math.abs(distanceFromLogTop(topRow, log) - (distanceBefore + 150)),
			).toBeLessThanOrEqual(1);
		}
	});

	test("a row above the view growing, e.g. an image loading, keeps the rows in view in place", async () => {
		const { screen } = await renderChatWithControls(manyMessages(100));

		const log = screen.getByRole("log").element() as HTMLElement;
		await vi.waitFor(() => {
			expect(isScrolledToBottom(log)).toBe(true);
		});
		scrollLogAsUser(log, log.scrollTop - 400);

		const { rowAboveView, rowInView } = await vi.waitFor(() => {
			const rows = screen.getByTestId("chat-message-row").elements();
			const logTop = log.getBoundingClientRect().top;
			const above = rows.find(
				(row) => row.getBoundingClientRect().bottom <= logTop,
			);
			const inView = rows.find(
				(row) => row.getBoundingClientRect().top >= logTop,
			);
			if (!above || !inView) {
				throw new Error("rows have not re-rendered for the scroll yet");
			}
			return { rowAboveView: above, rowInView: inView };
		});
		const distanceBefore = distanceFromLogTop(rowInView, log);

		const sizer = log.firstElementChild as HTMLElement;
		const sizeBefore = sizer.offsetHeight;
		const loadedImage = document.createElement("div");
		loadedImage.style.height = "120px";
		rowAboveView.append(loadedImage);
		await vi.waitFor(() => {
			expect(sizer.offsetHeight).toBeGreaterThan(sizeBefore);
		});

		expect(
			Math.abs(distanceFromLogTop(rowInView, log) - distanceBefore),
		).toBeLessThanOrEqual(1);
	});

	test("keeps the reading position when a new message arrives while scrolled up", async () => {
		const { screen, controls } = await renderChatWithControls(manyMessages(50));

		const log = screen.getByRole("log");
		await vi.waitFor(() => {
			expect(isScrolledToBottom(log.element() as HTMLElement)).toBe(true);
		});

		const element = log.element() as HTMLElement;
		element.dispatchEvent(new WheelEvent("wheel", { deltaY: -100 }));
		element.scrollTop = Math.floor(element.scrollHeight / 2);
		element.dispatchEvent(new Event("scroll"));

		await new Promise((resolve) => setTimeout(resolve, 300));
		// the rows measured above the view have shifted it from where it was scrolled to
		const readingPosition = element.scrollTop;

		controls.addMessage(
			createMessage({
				id: 51,
				publicId: "publicid-new",
				contents: "While away",
			}),
		);

		await expect.element(screen.getByText("New messages")).toBeInTheDocument();
		await new Promise((resolve) => setTimeout(resolve, 300));
		expect(element.scrollTop).toBe(readingPosition);
	});

	test("says the stream is down only once it has been down for the grace period", async () => {
		const screen = await renderChat([createMessage()]);

		setReadyState("CLOSED");
		await wait(CONNECTION_STATUS_GRACE_MS / 2);
		expect(screen.getByText("Disconnected").elements()).toHaveLength(0);

		await wait(CONNECTION_STATUS_GRACE_MS);
		await expect
			.element(screen.getByRole("status"))
			.toHaveTextContent("Disconnected");
	});

	test("never says the stream is down when it reconnects inside the grace period", async () => {
		const screen = await renderChat([createMessage()]);

		setReadyState("CONNECTING");
		await wait(CONNECTION_STATUS_GRACE_MS / 2);
		expect(screen.getByText("Connecting...").elements()).toHaveLength(0);

		setReadyState("CONNECTED");
		await wait(CONNECTION_STATUS_GRACE_MS * 2);
		expect(screen.getByText("Connecting...").elements()).toHaveLength(0);
		expect(screen.getByText("Disconnected").elements()).toHaveLength(0);
	});
});
