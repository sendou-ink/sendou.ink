import { createSignal } from "solid-js";
import { SendouButton } from "~/components/elements/Button";
import { SendouDialog } from "~/components/elements/Dialog";
import { toastQueue } from "~/components/elements/Toast";
import { Check, Link, RefreshCw } from "~/components/icons/lucide";
import { useCopyToClipboard } from "~/hooks/useCopyToClipboard";
import { useMutation } from "~/hooks/useMutation";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { useSearchParam } from "~/modules/search-params/hooks";
import * as mutations from "../api/lobby-mutations";
import { useLobbyView } from "../lobbies-hooks";
import { lobbySearchParams } from "../lobbies-search-params";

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
	const { lobbyRef } = useLobbyView();
	const [, setShareKey] = useSearchParam(lobbySearchParams, "key");
	const resetShareKey = useMutation(mutations.resetShareKey, {
		onResult: (result) => {
			// a rejected reset redirects with an error toast instead
			if (!result) return;

			toastQueue.add(
				{ message: t("lobbies:shareLink.resetSuccess"), variant: "success" },
				{ timeout: 5000 },
			);
			// a link-only lobby's address carries its share key, the old one no longer opening it
			if (result.linkOnlyShareKey) {
				setShareKey(result.linkOnlyShareKey, { replace: true });
			}
		},
	});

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
							<SendouButton
								variant="outlined"
								size="small"
								icon={<RefreshCw />}
								isPending={resetShareKey.pending()}
								onClick={() => resetShareKey(lobbyRef())}
								testId="lobby-reset-share-link-button"
							>
								{t("lobbies:shareLink.reset")}
							</SendouButton>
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
