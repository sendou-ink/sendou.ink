// twin-of: LobbyPlayerMenu.tsx@10c91400c632
import { createSignal, Show } from "solid-js";
import { SendouButton } from "~/components/elements/Button";
import { SendouMenu, SendouMenuItem } from "~/components/elements/Menu";
import { FormWithConfirm } from "~/components/FormWithConfirm";
import {
	Crown,
	MoreHorizontal,
	Pause,
	Play,
	UserX,
} from "~/components/icons/lucide";
import { useActionSubmit } from "~/hooks/useActionSubmit";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { useHasPermission } from "~/modules/permissions/hooks";
import { useLobbyView } from "../lobbies-hooks";
import { lobbyActionSchema } from "../lobbies-schemas";

/** The host's actions for a participant: sitting them out of the next set, making them the host and kicking them. One who left can only be kicked. */
export function LobbyPlayerMenu(props: { userId: number }) {
	const { t } = useTranslation(["lobbies"]);
	const { data } = useLobbyView();
	const isHost = useHasPermission(() => data.lobby, "MANAGE");
	const [isConfirmingKick, setIsConfirmingKick] = createSignal(false);
	const [isConfirmingMakeHost, setIsConfirmingMakeHost] = createSignal(false);
	const { submit } = useActionSubmit(lobbyActionSchema);

	const participant = () =>
		data.lobby.participants.find((candidate) => candidate.id === props.userId);
	const user = () =>
		participant() ??
		data.lobby.leftUsers.find((leftUser) => leftUser.id === props.userId);
	const canSitOut = () => participant()?.status === "IN_ROOM";
	const isOtherThanHost = () => user()?.id !== data.lobby.hostUserId;

	const menuUser = () => {
		const shownUser = user();
		if (!isHost() || !shownUser || data.lobby.endedAt !== null) return null;
		if (!canSitOut() && !isOtherThanHost()) return null;

		return shownUser;
	};

	return (
		<Show when={menuUser()}>
			{(shownUser) => (
				<>
					<SendouMenu
						trigger={
							<SendouButton
								size="miniscule"
								variant="minimal"
								icon={<MoreHorizontal />}
								aria-label="Actions"
								testId={`lobby-player-menu-${shownUser().id}`}
							/>
						}
					>
						{canSitOut() ? (
							<SendouMenuItem
								icon={participant()?.isSittingOut ? <Play /> : <Pause />}
								onAction={() =>
									submit("TOGGLE_SIT_OUT", { userId: shownUser().id })
								}
							>
								{participant()?.isSittingOut
									? t("lobbies:admin.undoSitOut")
									: t("lobbies:admin.sitOut")}
							</SendouMenuItem>
						) : null}
						{isOtherThanHost() && participant() ? (
							<SendouMenuItem
								icon={<Crown />}
								onAction={() => setIsConfirmingMakeHost(true)}
							>
								{t("lobbies:admin.makeHost")}
							</SendouMenuItem>
						) : null}
						{isOtherThanHost() ? (
							<SendouMenuItem
								icon={<UserX />}
								isDestructive
								onAction={() => setIsConfirmingKick(true)}
							>
								{t("lobbies:admin.kick")}
							</SendouMenuItem>
						) : null}
					</SendouMenu>
					<FormWithConfirm
						isOpen={isConfirmingMakeHost()}
						onOpenChange={setIsConfirmingMakeHost}
						dialogHeading={t("lobbies:admin.makeHost.heading", {
							user: shownUser().username,
						})}
						description={t("lobbies:admin.makeHost.explanation")}
						submitButtonText={t("lobbies:admin.makeHost")}
						onConfirm={() => submit("MAKE_HOST", { userId: shownUser().id })}
					/>
					<FormWithConfirm
						isOpen={isConfirmingKick()}
						onOpenChange={setIsConfirmingKick}
						dialogHeading={t("lobbies:admin.kick.heading", {
							user: shownUser().username,
						})}
						description={t("lobbies:admin.kick.explanation")}
						submitButtonText={t("lobbies:admin.kick")}
						onConfirm={() => submit("KICK", { userId: shownUser().id })}
					/>
				</>
			)}
		</Show>
	);
}
