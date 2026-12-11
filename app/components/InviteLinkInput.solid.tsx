// twin-of: InviteLinkInput.tsx@b8806992ff55
import { createUniqueId } from "solid-js";
import { SendouButton } from "~/components/elements/Button";
import { Check, Clipboard } from "~/components/icons/lucide";
import { Label } from "~/components/Label";
import { useCopyToClipboard } from "~/hooks/useCopyToClipboard";
import { useTranslation } from "~/modules/i18n/useTranslation";
import styles from "./InviteLinkInput.module.css";

/** A labeled read-only invite link with a copy to clipboard button. */
export function InviteLinkInput(props: {
	link: string;
	/** Overrides the default "Invite link" label. */
	label?: string;
}) {
	const { t } = useTranslation(["common"]);
	const id = createUniqueId();
	const { copyToClipboard, copySuccess } = useCopyToClipboard();

	return (
		<div>
			<Label for={id}>{props.label ?? t("common:inviteLink")}</Label>
			<div class={styles.row}>
				<input
					type="text"
					value={props.link}
					readonly
					id={id}
					onFocus={(e) => e.currentTarget.select()}
					data-testid="invite-link-input"
				/>
				<SendouButton
					shape="square"
					variant={copySuccess() ? "outlined-success" : "outlined"}
					onClick={() => copyToClipboard(props.link)}
					icon={copySuccess() ? <Check /> : <Clipboard />}
					aria-label={t("common:actions.copyToClipboard")}
					data-testid="copy-invite-link-button"
				/>
			</div>
		</div>
	);
}
