// twin-of: TopRightButtons.tsx@ebe3d679016d
import { useLocation } from "@solidjs/router";
import {
	type Accessor,
	createEffect,
	createSignal,
	onSettled,
	Show,
} from "solid-js";
import { useChatContext } from "~/features/chat/ChatProvider";
import { StatusActivity } from "~/features/global-status/components/StatusActivity";
import { ScannerActivity } from "~/features/scanner/components/ScannerActivity";
import { VoiceActivity } from "~/features/voice/components/VoiceActivity";
import { useLayoutSize } from "~/hooks/useLayoutSize";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { IS_E2E_TEST_RUN } from "~/utils/e2e";
import * as Presence from "~/utils/presence";
import { SUPPORT_PAGE } from "~/utils/urls";
import { LinkButton, SendouButton } from "../elements/Button";
import { SendouModal } from "../elements/Dialog";
import { Heart, LogIn, MessageSquare } from "../icons/lucide";
import { AnythingAdder } from "./AnythingAdder";
import { ChatSidebar } from "./ChatSidebar";
import { GlobalSearch, LoggedOutGlobalSearch } from "./GlobalSearch";
import { LogInButtonContainer } from "./LogInButtonContainer";
import styles from "./TopRightButtons.module.css";

export function TopRightButtons(props: {
	showSupport: boolean;
	isLoggedIn: boolean;
}) {
	const { t } = useTranslation(["common", "front"]);
	let activitiesElement!: HTMLDivElement;

	onSettled(() => animateActivities(activitiesElement));

	return (
		<div class={styles.container}>
			{props.showSupport ? (
				<>
					<div class={styles.supportWrapper}>
						<LinkButton
							to={SUPPORT_PAGE}
							size="small"
							icon={<Heart />}
							variant="ghost"
						>
							{t("common:pages.support")}
						</LinkButton>
					</div>
					<div class={styles.supportWrapperCompact}>
						<LinkButton
							to={SUPPORT_PAGE}
							size="small"
							icon={<Heart />}
							variant="ghost"
							shape="square"
						/>
					</div>
				</>
			) : null}
			<div class={styles.searchAndAddContainer}>
				<div ref={activitiesElement} class={styles.activities}>
					<StatusActivity />
					<VoiceActivity />
					<ScannerActivity />
				</div>
				<div class={styles.searchWrapper}>
					{props.isLoggedIn ? <GlobalSearch /> : <LoggedOutGlobalSearch />}
				</div>
				{props.isLoggedIn ? <AnythingAdder /> : null}
			</div>
			{props.isLoggedIn ? (
				<ChatButtons />
			) : (
				<LogInButtonContainer>
					<SendouButton type="submit" size="small" icon={<LogIn />}>
						{t("front:mobileNav.login")}
					</SendouButton>
				</LogInButtonContainer>
			)}
		</div>
	);
}

function ChatButtons() {
	const { t } = useTranslation(["common"]);
	const chatContext = useChatContext();
	const layoutSize = useLayoutSize();
	const [modalOpen, setModalOpen] = useTabletModal(
		() => layoutSize() === "tablet",
		() => chatContext?.chatOpenRequest() ?? 0,
	);

	return (
		<Show when={chatContext}>
			{(chat) => {
				const setModalOpenAndSync = (open: boolean) => {
					setModalOpen(open);
					chat().setChatOpen(open);
				};

				return (
					<>
						{!chat().chatOpen() ? (
							<div class={styles.chatButtonWrapperPersistent}>
								<ChatButton
									onClick={() => chat().setChatOpen(true)}
									unreadCount={chat().totalUnreadCount()}
								/>
							</div>
						) : null}
						<div class={styles.chatButtonWrapperModal}>
							<ChatButton
								onClick={() => setModalOpenAndSync(!modalOpen())}
								unreadCount={chat().totalUnreadCount()}
							/>
						</div>
						<Show when={modalOpen()}>
							<SendouModal
								class={styles.chatSidebarModal}
								isDismissable
								aria-label={t("common:chat.sidebar.title")}
								onClose={() => setModalOpenAndSync(false)}
							>
								<ChatSidebar />
							</SendouModal>
						</Show>
					</>
				);
			}}
		</Show>
	);
}

/** Open state of a tablet-layout-only modal; leaving that layout or navigating closes it. */
function useTabletModal(
	isTabletLayout: Accessor<boolean>,
	openRequest: Accessor<number>,
) {
	const location = useLocation();
	const [openedOnPathname, setOpenedOnPathname] = createSignal<string | null>(
		null,
	);

	let handledOpenRequest: number | null = null;
	createEffect(
		() => ({
			request: openRequest(),
			isTablet: isTabletLayout(),
			pathname: location.pathname,
		}),
		({ request, isTablet, pathname }) => {
			if (handledOpenRequest === null || request === handledOpenRequest) {
				handledOpenRequest = request;
				return;
			}
			handledOpenRequest = request;
			if (isTablet) setOpenedOnPathname(pathname);
		},
	);

	const isOpen = () =>
		isTabletLayout() && openedOnPathname() === location.pathname;
	const setIsOpen = (open: boolean) =>
		setOpenedOnPathname(open ? location.pathname : null);

	return [isOpen, setIsOpen] as const;
}

function ChatButton(props: { onClick: () => void; unreadCount?: number }) {
	return (
		<>
			<SendouButton
				shape="square"
				size="small"
				icon={<MessageSquare />}
				variant="ghost"
				onClick={() => props.onClick()}
				testId="chat-toggle-button"
			/>
			{props.unreadCount ? (
				<span
					class={styles.chatUnreadBadge}
					role="status"
					aria-label={`${props.unreadCount} unread chat ${props.unreadCount === 1 ? "message" : "messages"}`}
				>
					{props.unreadCount}
				</span>
			) : null}
		</>
	);
}

function animateActivities(element: HTMLDivElement) {
	if (IS_E2E_TEST_RUN) return;

	return Presence.observe(element);
}
