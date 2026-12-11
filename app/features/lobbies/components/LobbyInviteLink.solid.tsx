// twin-of: LobbyInviteLink.tsx@d013c40f2668
import { createEffect, createSignal } from "solid-js";
import { ActionButton } from "~/components/ActionButton";
import { SendouButton } from "~/components/elements/Button";
import { SendouDialog } from "~/components/elements/Dialog";
import { toastQueue } from "~/components/elements/Toast";
import { Check, Link, RefreshCw } from "~/components/icons/lucide";
import { useFetcher } from "~/glue/fetcher";
import { useCopyToClipboard } from "~/hooks/useCopyToClipboard";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { lobbyActionSchema } from "../lobbies-schemas";

/** The lobby's invite link to copy, for the host in a dialog that also resets it. */
export function LobbyInviteLink(props: { link: string; isHost: boolean }) {
	return (
		<>
			{props.isHost ? (
				<HostInviteLinkDialog link={props.link} />
			) : (
				<CopyInviteLinkButton link={props.link} />
			)}
		</>
	);
}

function HostInviteLinkDialog(props: { link: string }) {
	const { t } = useTranslation(["lobbies", "common"]);
	const [isOpen, setIsOpen] = createSignal(false);
	const resetFetcher = useFetcher();
	let previousResetState = "idle";

	// a rejected reset redirects with an error toast instead, leaving its data unset
	createEffect(
		() => ({ state: resetFetcher.state(), data: resetFetcher.data() }),
		({ state, data }) => {
			if (previousResetState !== "idle" && state === "idle" && data === null) {
				toastQueue.add(
					{ message: t("lobbies:shareLink.resetSuccess"), variant: "success" },
					{ timeout: 5000 },
				);
			}
			previousResetState = state;
		},
	);

	return (
		<>
			<SendouButton
				size="small"
				variant="outlined"
				icon={<Link />}
				onClick={() => setIsOpen(true)}
				testId="lobby-invite-link-button"
			>
				{t("common:inviteLink")}
			</SendouButton>
			{isOpen() ? (
				<SendouDialog
					heading={t("common:inviteLink")}
					onClose={() => setIsOpen(false)}
				>
					<div class="stack md items-start">
						<p class="text-lighter text-sm">
							{t("lobbies:shareLink.explanation")}
						</p>
						<div class="stack horizontal sm">
							<CopyInviteLinkButton link={props.link} />
							<ActionButton
								schema={lobbyActionSchema}
								action="RESET_SHARE_KEY"
								fetcher={resetFetcher}
								variant="outlined"
								size="small"
								icon={<RefreshCw />}
								testId="lobby-reset-share-link-button"
							>
								{t("lobbies:shareLink.reset")}
							</ActionButton>
						</div>
					</div>
				</SendouDialog>
			) : null}
		</>
	);
}

function CopyInviteLinkButton(props: { link: string }) {
	const { t } = useTranslation(["lobbies"]);
	const { copyToClipboard, copySuccess } = useCopyToClipboard();

	return (
		<SendouButton
			variant={copySuccess() ? "outlined-success" : "outlined"}
			size="small"
			icon={copySuccess() ? <Check /> : <Link />}
			onClick={() => copyToClipboard(props.link)}
			testId="lobby-copy-share-link-button"
		>
			{t("lobbies:shareLink.copy")}
		</SendouButton>
	);
}
