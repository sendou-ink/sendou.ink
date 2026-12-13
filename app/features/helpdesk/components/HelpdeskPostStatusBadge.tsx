import clsx from "clsx";
import {
	Ban,
	CircleCheck,
	Clock,
	type LucideIcon,
	UserCheck,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import type {
	HelpdeskOutcome,
	HelpdeskPostStatus,
} from "../helpdesk-constants";
import styles from "./HelpdeskPostStatusBadge.module.css";

/** The post's status, or its outcome once resolved. `iconOnly` shows just its icon, with the text as its label, for rows short on space. */
export function HelpdeskPostStatusBadge({
	status,
	outcome,
	iconOnly,
	isTournament = false,
}: {
	status: HelpdeskPostStatus;
	outcome: HelpdeskOutcome | null;
	iconOnly?: boolean;
	/** A tournament post waits for an organizer rather than the staff. */
	isTournament?: boolean;
}) {
	const { t } = useTranslation(["helpdesk"]);

	const label =
		status === "RESOLVED" && outcome
			? t(`helpdesk:post.outcome.${outcome}`)
			: status === "ASSIGNED"
				? t("helpdesk:post.status.ASSIGNED")
				: isTournament
					? t("helpdesk:post.status.OPEN_TOURNAMENT")
					: t("helpdesk:post.status.OPEN");

	const Icon = iconOf(status, outcome);

	return (
		<span
			className={clsx(styles.badge, {
				[styles.iconOnly]: iconOnly,
				[styles.open]: status === "OPEN",
				[styles.assigned]: status === "ASSIGNED",
				[styles.granted]: outcome === "RESOLVED",
			})}
			title={iconOnly ? label : undefined}
			data-testid="helpdesk-post-status"
		>
			<Icon size={iconOnly ? 16 : 14} aria-hidden />
			<span className={clsx({ [styles.visuallyHidden]: iconOnly })}>
				{label}
			</span>
		</span>
	);
}

function iconOf(
	status: HelpdeskPostStatus,
	outcome: HelpdeskOutcome | null,
): LucideIcon {
	if (status === "OPEN") return Clock;
	if (status === "ASSIGNED") return UserCheck;
	if (outcome === "CANCELED") return Ban;

	return CircleCheck;
}
