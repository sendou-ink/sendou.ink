// twin-of: DroppedOutPopover.tsx@63f4a2d135ad
import { SendouButton } from "~/components/elements/Button";
import { SendouPopover } from "~/components/elements/Popover";
import { LogOut } from "~/components/icons/lucide";
import { useTranslation } from "~/modules/i18n/useTranslation";
import styles from "./DroppedOutPopover.module.css";

export function DroppedOutPopover() {
	const { t } = useTranslation(["tournament"]);

	return (
		<SendouPopover
			trigger={
				<SendouButton
					variant="minimal"
					shape="circle"
					class={styles.trigger}
					icon={<LogOut />}
					aria-label={t("tournament:team.droppedOut.header")}
				/>
			}
		>
			<div class={styles.content}>
				<div class="font-bold">{t("tournament:team.droppedOut.header")}</div>
				<div>{t("tournament:team.droppedOut.explanation")}</div>
			</div>
		</SendouPopover>
	);
}
