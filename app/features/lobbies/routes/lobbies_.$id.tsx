import type { RouteProps } from "@solidjs/router";
import { defineFileRoute } from "@solidjs/router/fs";
import { Catcher } from "~/components/Catcher";
import { LinkButton } from "~/components/elements/Button";
import { Lock } from "~/components/icons/lucide";
import { Main } from "~/components/Main";
import { MatchPage } from "~/components/match-page/MatchPage";
import { createLiveData, useLiveQueries } from "~/features/chat/chat-hooks";
import { useEventsTopic } from "~/features/events/events-hooks";
import { UserCardsContext } from "~/features/user-card/components/UserCard";
import { useUserCardFriendCodes } from "~/features/user-card/user-card-hooks";
import { useVoiceFollow } from "~/features/voice/voice-hooks";
import { useMetaTags } from "~/hooks/useMetaTags";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { useLocationSearchParams } from "~/modules/search-params/hooks";
import { databaseTimestampToDate } from "~/utils/dates";
import { ogPageImage } from "~/utils/meta-tags";
import type { SendouRouteHandle } from "~/utils/route-handle";
import { lobbiesPage, navIconUrl } from "~/utils/urls";
import type { LobbyData } from "../api/lobby-queries";
import * as queries from "../api/lobby-queries";
import { LobbyApplications } from "../components/LobbyApplications";
import { LobbyDetails } from "../components/LobbyDetails";
import { LobbyMatchBanner } from "../components/LobbyMatchBanner";
import { LobbyMatchHeader } from "../components/LobbyMatchHeader";
import { LobbyMatchTabs } from "../components/LobbyMatchTabs";
import { LobbyParticipants } from "../components/LobbyParticipants";
import { LobbyStartBanner } from "../components/LobbyStartBanner";
import { LobbyViewerPanel } from "../components/LobbyViewerPanel";
import {
	LobbyContext,
	useLobbyView,
	useRevalidateOnStatusChange,
} from "../lobbies-hooks";
import { lobbySearchParams } from "../lobbies-search-params";
import { lobbyChannel } from "../lobbies-utils";

export const route = defineFileRoute("/lobbies/:id", {
	preload: ({ params, location }) => {
		const { key } = lobbySearchParams.parse(
			new URLSearchParams(location.search),
		);
		void queries.lobbyView(params.id, key);
		void queries.lobbyWeapons(params.id, key);
	},
	info: { chatRooms: (params) => queries.lobbyChatRooms(params.id) },
});

// what `queries.lobbyView` answers for a link-only lobby opened without its link
const LINK_ONLY_STATUS = 403;

export const handle: SendouRouteHandle = {
	i18n: ["lobbies", "q", "scrims", "user"],
	breadcrumb: () => ({
		imgPath: navIconUrl("lobbies"),
		href: lobbiesPage(),
		type: "IMAGE",
	}),
};

export default function LobbyPage(props: RouteProps<"/lobbies/:id">) {
	const searchParams = useLocationSearchParams(lobbySearchParams);
	const data = createLiveData(queries.lobbyView, () => [
		props.params.id,
		searchParams().key,
	]);
	const weapons = createLiveData(queries.lobbyWeapons, () => [
		props.params.id,
		searchParams().key,
	]);
	const lobbyRef = () => ({
		lobbyId: data().lobby.id,
		shareKey: searchParams().key,
	});

	useUserCardFriendCodes(() => data().userCards);

	useMetaTags(() => ({
		title: data().lobby.name,
		description: metaDescription(data().lobby),
		image: ogPageImage("lobbies"),
	}));

	return (
		<LobbyContext value={{ data, weapons, lobbyRef }}>
			<UserCardsContext value={() => data().userCards}>
				<LobbyPageContent />
			</UserCardsContext>
		</LobbyContext>
	);
}

function LobbyPageContent() {
	const { data, hasStarted } = useLobbyView();
	const isEnded = () => data().lobby.endedAt !== null;

	useEventsTopic(
		() => lobbyChannel(data().lobby.id),
		() => !isEnded(),
	);
	useLiveQueries(queries.LOBBY_PAGE_KEYS);
	useVoiceFollow(() => ({
		roomIds: data().sets.flatMap((set) =>
			[set.alphaChatRoomId, set.bravoChatRoomId].filter(
				(roomId) => roomId !== null,
			),
		),
		targetRoomId: data().teamChatRoomId,
	}));
	useRevalidateOnStatusChange();

	return (
		<Main>
			<MatchPage>
				<LobbyMatchHeader />
				<LobbyViewerPanel />
				<LobbyApplications />
				{hasStarted() || isEnded() ? (
					<LobbyMatchBanner />
				) : (
					<LobbyStartBanner />
				)}
				<LobbyMatchTabs />
				<LobbyDetails />
				{!hasStarted() ? <LobbyParticipants /> : null}
			</MatchPage>
		</Main>
	);
}

export function ErrorBoundary(props: { error: unknown }) {
	return (
		<>
			{errorStatus(props.error) === LINK_ONLY_STATUS ? (
				<LinkOnlyLobby />
			) : (
				<Catcher error={props.error} />
			)}
		</>
	);
}

function LinkOnlyLobby() {
	const { t } = useTranslation(["lobbies"]);

	return (
		<Main class="stack md items-center text-center">
			<Lock size={32} class="text-lighter" />
			<h2>{t("lobbies:linkOnly.heading")}</h2>
			<p class="text-lighter">{t("lobbies:linkOnly.explanation")}</p>
			<LinkButton to={lobbiesPage()} variant="outlined" size="small">
				{t("lobbies:linkOnly.browse")}
			</LinkButton>
		</Main>
	);
}

/** The status the lobby's query failed with: the thrown response's in the server render, the server function call's on the client. */
function errorStatus(error: unknown) {
	if (error instanceof Response) return error.status;
	if (
		error instanceof Error &&
		"status" in error &&
		typeof error.status === "number"
	) {
		return error.status;
	}

	return null;
}

function metaDescription(lobby: LobbyData["lobby"]) {
	// link previews (e.g. Discord) are rendered without the reader's time zone
	// biome-ignore lint/plugin: text of a link preview, not of the page
	const startsAt = new Intl.DateTimeFormat("en-US", {
		timeZone: "UTC",
		weekday: "short",
		month: "short",
		day: "numeric",
		hour: "numeric",
		minute: "numeric",
		timeZoneName: "short",
	}).format(databaseTimestampToDate(lobby.startsAt));
	const summary = [
		`Hosted by ${lobby.hostUsername}`,
		`Bo${lobby.bestOf} ${lobby.modes.join("/")}`,
		lobby.endedAt === null ? `Starts ${startsAt}` : "Ended",
	].join(" · ");

	return lobby.description ? `${summary}. ${lobby.description}` : summary;
}
