// twin-of: LogInPopover.tsx@dc28bf31993f
import type { JSX } from "@solidjs/web";
import { LogIn } from "~/components/icons/lucide";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { SendouButton } from "./elements/Button";
import { SendouPopover } from "./elements/Popover";
import styles from "./LogInPopover.module.css";
import { LogInButtonContainer } from "./layout/LogInButtonContainer";

/** Wraps a trigger a logged out user can't use, prompting them to log in instead. */
export function LogInPopover(props: { children: JSX.Element }) {
	const { t } = useTranslation(["common"]);

	return (
		<SendouPopover trigger={props.children} popoverClassName={styles.popover}>
			<div class={styles.text}>{t("common:logInPrompt")}</div>
			<LogInButtonContainer>
				<SendouButton
					type="submit"
					size="small"
					icon={<LogIn />}
					data-testid="log-in-popover-button"
				>
					{t("common:header.login.discord")}
				</SendouButton>
			</LogInButtonContainer>
		</SendouPopover>
	);
}
