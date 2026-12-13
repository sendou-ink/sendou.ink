import clsx from "clsx";
import { SendouRadio, SendouRadioGroup } from "~/components/elements/Radio";
import { Check } from "~/components/icons/lucide";
import { StatusDot } from "~/components/StatusDot";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { PRESENCE_CHOICES } from "../presence-constants";
import type { PresenceChoice } from "../presence-types";
import styles from "./OwnPresencePicker.module.css";

/** Radio list of the statuses the logged in user can pick, each with its dot and a short help line. */
export function OwnPresencePicker(props: {
	choice: PresenceChoice;
	onPick: (choice: PresenceChoice) => void;
	class?: string;
}) {
	const { t } = useTranslation(["common"]);

	return (
		<SendouRadioGroup
			value={props.choice}
			onChange={(value) => props.onPick(value as PresenceChoice)}
			aria-label={t("common:presence.picker")}
			class={clsx(styles.choices, props.class)}
		>
			{PRESENCE_CHOICES.map((option) => (
				<SendouRadio
					value={option}
					class={styles.choice}
					data-testid={`presence-choice-${option}`}
				>
					<span aria-hidden="true" class={styles.choiceDot}>
						<StatusDot status={option} size="sm" />
					</span>
					<span class={styles.choiceText}>
						<span class={styles.choiceLabel}>
							{t(`common:presence.choice.${option}`)}
						</span>
						<span class={styles.choiceHelp}>
							{t(`common:presence.choiceHelp.${option}`)}
						</span>
					</span>
					{option === props.choice ? (
						<Check class={styles.choiceCheck} aria-hidden="true" />
					) : null}
				</SendouRadio>
			))}
		</SendouRadioGroup>
	);
}
