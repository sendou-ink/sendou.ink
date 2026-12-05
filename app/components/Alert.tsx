import clsx from "clsx";
import { Check, createLucideIcon, ExclamationMark, X } from "lucide-react";
import type * as React from "react";
import { assertUnreachable } from "~/utils/types";
import styles from "./Alert.module.css";

const InfoMark = createLucideIcon("info-mark", [
	["path", { d: "M12 20V10", key: "stem" }],
	["path", { d: "M12 4h.01", key: "dot" }],
]);

export type AlertVariation = "INFO" | "WARNING" | "ERROR" | "SUCCESS";

export function Alert({
	children,
	action,
	textClassName,
	alertClassName,
	variation = "INFO",
	tiny = false,
}: {
	children: React.ReactNode;
	/** Button(s) shown next to the text, or under it when there is no room. Recolored to match the alert. */
	action?: React.ReactNode;
	textClassName?: string;
	alertClassName?: string;
	variation?: AlertVariation;
	tiny?: boolean;
}) {
	return (
		<div
			className={clsx(styles.alert, alertClassName, {
				[styles.tiny]: tiny,
				[styles.info]: variation === "INFO",
				[styles.warning]: variation === "WARNING",
				[styles.error]: variation === "ERROR",
				[styles.success]: variation === "SUCCESS",
			})}
		>
			<span className={styles.icon}>
				<Icon variation={variation} />
			</span>
			<div className={styles.body}>
				<div className={clsx(styles.text, textClassName)}>{children}</div>
				{action ? <div className={styles.action}>{action}</div> : null}
			</div>
		</div>
	);
}

function Icon({ variation }: { variation: AlertVariation }) {
	switch (variation) {
		case "INFO":
			return <InfoMark aria-hidden />;
		case "WARNING":
			return <ExclamationMark aria-hidden />;
		case "ERROR":
			return <X aria-hidden />;
		case "SUCCESS":
			return <Check aria-hidden />;
		default:
			assertUnreachable(variation);
	}
}
