import clsx from "clsx";
import { Check } from "lucide-react";
import { useTranslation } from "react-i18next";
import { SendouRadio, SendouRadioGroup } from "~/components/elements/Radio";
import { StatusDot } from "~/components/StatusDot";
import { PRESENCE_CHOICES } from "../presence-constants";
import type { PresenceChoice } from "../presence-types";
import styles from "./OwnPresencePicker.module.css";

/** Radio list of the statuses the logged in user can pick, each with its dot and a short help line. */
export function OwnPresencePicker({
	choice,
	onPick,
	className,
}: {
	choice: PresenceChoice;
	onPick: (choice: PresenceChoice) => void;
	className?: string;
}) {
	const { t } = useTranslation(["common"]);

	return (
		<SendouRadioGroup
			value={choice}
			onChange={(value) => onPick(value as PresenceChoice)}
			aria-label={t("common:presence.picker")}
			className={clsx(styles.choices, className)}
		>
			{PRESENCE_CHOICES.map((option) => (
				<SendouRadio
					key={option}
					value={option}
					className={styles.choice}
					data-testid={`presence-choice-${option}`}
				>
					<span aria-hidden className={styles.choiceDot}>
						<StatusDot status={option} size="sm" />
					</span>
					<span className={styles.choiceText}>
						<span className={styles.choiceLabel}>
							{t(`common:presence.choice.${option}`)}
						</span>
						<span className={styles.choiceHelp}>
							{t(`common:presence.choiceHelp.${option}`)}
						</span>
					</span>
					{option === choice ? (
						<Check className={styles.choiceCheck} aria-hidden />
					) : null}
				</SendouRadio>
			))}
		</SendouRadioGroup>
	);
}
