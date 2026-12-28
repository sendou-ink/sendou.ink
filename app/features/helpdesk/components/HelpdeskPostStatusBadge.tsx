import { dynamic } from "@solidjs/web";
import {
	Ban,
	CircleCheck,
	Clock,
	type LucideIcon,
	UserCheck,
} from "~/components/icons/lucide";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type {
	HelpdeskOutcome,
	HelpdeskPostStatus,
} from "../helpdesk-constants";
import styles from "./HelpdeskPostStatusBadge.module.css";

/** The post's status, or its outcome once resolved. `iconOnly` shows just its icon, with the text as its label, for rows short on space. */
export function HelpdeskPostStatusBadge(props: {
	status: HelpdeskPostStatus;
	outcome: HelpdeskOutcome | null;
	iconOnly?: boolean;
	/** A tournament post waits for an organizer rather than the staff. */
	isTournament?: boolean;
}) {
	const { t } = useTranslation(["helpdesk"]);

	const label = () =>
		props.status === "RESOLVED" && props.outcome
			? t(`helpdesk:post.outcome.${props.outcome}`)
			: props.status === "ASSIGNED"
				? t("helpdesk:post.status.ASSIGNED")
				: props.isTournament
					? t("helpdesk:post.status.OPEN_TOURNAMENT")
					: t("helpdesk:post.status.OPEN");

	const Icon = dynamic(() => iconOf(props.status, props.outcome));

	return (
		<span
			class={[
				styles.badge,
				{
					[styles.iconOnly]: Boolean(props.iconOnly),
					[styles.open]: props.status === "OPEN",
					[styles.assigned]: props.status === "ASSIGNED",
					[styles.granted]: props.outcome === "RESOLVED",
				},
			]}
			title={props.iconOnly ? label() : undefined}
			data-testid="helpdesk-post-status"
		>
			<Icon size={props.iconOnly ? 16 : 14} aria-hidden="true" />
			<span class={props.iconOnly ? styles.visuallyHidden : undefined}>
				{label()}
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
