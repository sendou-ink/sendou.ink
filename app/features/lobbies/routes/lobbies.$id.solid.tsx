// twin-of: lobbies.$id.tsx@bbb8471c875f

import { Catcher } from "~/components/Catcher";
import { LinkButton } from "~/components/elements/Button";
import { Lock } from "~/components/icons/lucide";
import { Main } from "~/components/Main";
import { MatchPage } from "~/components/match-page/MatchPage";
import { useTopicRevalidation } from "~/features/chat/chat-hooks";
import { useVoiceFollow } from "~/features/voice/voice-hooks";
import { isRouteErrorResponse } from "~/glue/types";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { databaseTimestampToDate } from "~/utils/dates";
import type { MetaFunction } from "~/utils/http";
import { metaTags, ogPageImage } from "~/utils/remix";
import type { SendouRouteHandle } from "~/utils/remix.server";
import { lobbiesPage, navIconUrl } from "~/utils/urls";
import { LobbyApplications } from "../components/LobbyApplications";
import { LobbyDetails } from "../components/LobbyDetails";
import { LobbyMatchBanner } from "../components/LobbyMatchBanner";
import { LobbyMatchHeader } from "../components/LobbyMatchHeader";
import { LobbyMatchTabs } from "../components/LobbyMatchTabs";
import { LobbyParticipants } from "../components/LobbyParticipants";
import { LobbyStartBanner } from "../components/LobbyStartBanner";
import { LobbyViewerPanel } from "../components/LobbyViewerPanel";
import type { LobbyLoaderData, loader } from "../loaders/lobbies.$id.server";
import { LOBBY_LINK_ONLY_ERROR } from "../lobbies-constants";
import { useLobbyView, useRevalidateOnStatusChange } from "../lobbies-hooks";
import { lobbyChannel } from "../lobbies-utils";

export const meta: MetaFunction<typeof loader> = (args) => {
	const lobby = args.loaderData?.lobby;

	return metaTags({
		title: lobby?.name ?? "Lobby",
		description: lobby ? metaDescription(lobby) : undefined,
		image: ogPageImage("lobbies"),
		location: args.location,
	});
};

export const handle: SendouRouteHandle = {
	i18n: ["lobbies", "q", "scrims", "user"],
	breadcrumb: () => ({
		imgPath: navIconUrl("lobbies"),
		href: lobbiesPage(),
		type: "IMAGE",
	}),
};

export default function LobbyPage() {
	const { data, hasStarted } = useLobbyView();
	const isEnded = () => data.lobby.endedAt !== null;

	useTopicRevalidation(
		() => lobbyChannel(data.lobby.id),
		() => !isEnded(),
	);
	useVoiceFollow(() => ({
		roomIds: data.sets.flatMap((set) =>
			[set.alphaChatRoomId, set.bravoChatRoomId].filter(
				(roomId) => roomId !== null,
			),
		),
		targetRoomId: data.teamChatRoomId,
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
			{isRouteErrorResponse(props.error) &&
			props.error.data === LOBBY_LINK_ONLY_ERROR ? (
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

function metaDescription(lobby: LobbyLoaderData["lobby"]) {
	// link previews (e.g. Discord) are rendered without the reader's time zone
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
