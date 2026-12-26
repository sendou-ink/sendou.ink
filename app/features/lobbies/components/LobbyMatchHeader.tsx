import { Show } from "solid-js";
import { LinkButton, SendouButton } from "~/components/elements/Button";
import { FormWithConfirm } from "~/components/FormWithConfirm";
import { CircleStop, Pencil } from "~/components/icons/lucide";
import { MatchPageHeader } from "~/components/match-page/MatchPageHeader";
import { useMutation } from "~/hooks/useMutation";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { useHasPermission } from "~/modules/permissions/hooks";
import * as mutations from "../api/lobby-mutations";
import { useLobbyView } from "../lobbies-hooks";
import { editLobbyPage, lobbyShareLink } from "../lobbies-utils";
import { LobbyInviteLink } from "./LobbyInviteLink";

export function LobbyMatchHeader() {
	const { t } = useTranslation(["lobbies"]);
	const { data } = useLobbyView();
	const isHost = useHasPermission(() => data().lobby, "MANAGE");
	const isOngoing = () => data().lobby.endedAt === null;
	const shareKey = () => (isOngoing() ? data().lobby.shareKey : null);

	return (
		<MatchPageHeader
			subtitle={[
				t(`lobbies:label.${data().lobby.label}`),
				t(`lobbies:status.${data().status}`),
			].join(" · ")}
			topRight={
				shareKey() || (isHost() && isOngoing()) ? (
					<div class="stack horizontal sm items-center flex-wrap">
						<Show when={shareKey()}>
							{(key) => (
								<LobbyInviteLink
									link={lobbyShareLink({
										lobbyId: data().lobby.id,
										shareKey: key(),
									})}
									isHost={isHost()}
								/>
							)}
						</Show>
						{isHost() && isOngoing() ? (
							<HostControls lobbyId={data().lobby.id} />
						) : null}
					</div>
				) : undefined
			}
		>
			{data().lobby.name}
		</MatchPageHeader>
	);
}

function HostControls(props: { lobbyId: number }) {
	const { t } = useTranslation(["lobbies", "common"]);
	const { lobbyRef } = useLobbyView();
	const endLobby = useMutation(mutations.endLobby);

	return (
		<>
			<LinkButton
				to={editLobbyPage(props.lobbyId)}
				size="small"
				variant="outlined"
				icon={<Pencil />}
				testId="lobby-edit-button"
			>
				{t("common:actions.edit")}
			</LinkButton>
			<FormWithConfirm
				dialogHeading={t("lobbies:admin.end.heading")}
				submitButtonText={t("lobbies:admin.end")}
				submitButtonVariant="destructive"
				onConfirm={() => void endLobby(lobbyRef())}
			>
				<SendouButton
					variant="outlined-destructive"
					size="small"
					icon={<CircleStop />}
					isPending={endLobby.pending()}
					testId="lobby-end-button"
				>
					{t("lobbies:admin.end")}
				</SendouButton>
			</FormWithConfirm>
		</>
	);
}
