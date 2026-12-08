// twin-of: CopyToClipboardPopover.tsx@798ae25822e2
import type { JSX } from "@solidjs/web";
import { SendouButton } from "~/components/elements/Button";
import { SendouPopover } from "~/components/elements/Popover";
import { Check, Clipboard } from "~/components/icons/lucide";
import { useCopyToClipboard } from "~/hooks/useCopyToClipboard";
import { useTranslation } from "~/modules/i18n/useTranslation";

interface CopyToClipboardPopoverProps {
	url: string;
	trigger: JSX.Element;
}

export function CopyToClipboardPopover(props: CopyToClipboardPopoverProps) {
	const { t } = useTranslation(["common"]);
	const { copyToClipboard, copySuccess } = useCopyToClipboard();

	return (
		<SendouPopover trigger={props.trigger}>
			<div class="stack sm">
				<input defaultValue={props.url} readonly />
				<SendouButton
					size="miniscule"
					variant="minimal"
					onClick={() => copyToClipboard(props.url)}
					icon={copySuccess() ? <Check /> : <Clipboard />}
				>
					{t("common:actions.copyToClipboard")}
				</SendouButton>
			</div>
		</SendouPopover>
	);
}
