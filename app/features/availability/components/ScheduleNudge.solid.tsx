import clsx from "clsx";
import { createSignal, Show } from "solid-js";
import { SendouButton } from "~/components/elements/Button";
import { CalendarPlus, X } from "~/components/icons/lucide";
import { useActionSubmit } from "~/hooks/useActionSubmit";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { EVENTS_PAGE } from "~/utils/urls";
import { dismissScheduleNudgeSchema } from "../availability-schemas";
import { scheduleWeekSearchParams } from "../availability-search-params";
import styles from "./ScheduleNudge.module.css";

/** Band under the events header on the last day of the week while next week is empty; dismissal is remembered for the week. */
export function ScheduleNudge(props: {
	/** Bleeds past the mobile events panel's padding rather than the sidebar's. */
	panel?: boolean;
}) {
	const { t } = useTranslation(["front"]);
	const [dismissed, setDismissed] = createSignal(false);
	const { submit } = useActionSubmit(dismissScheduleNudgeSchema, {
		action: EVENTS_PAGE,
		encType: "application/json",
	});

	const dismiss = () => {
		setDismissed(true);
		submit("DISMISS_SCHEDULE_NUDGE", { revalidateRoot: true });
	};

	return (
		<Show when={!dismissed()}>
			<div
				class={clsx(
					styles.container,
					props.panel ? styles.panel : styles.sidebar,
				)}
			>
				<a
					href={scheduleWeekSearchParams.href(EVENTS_PAGE, { week: "next" })}
					class={styles.link}
				>
					<CalendarPlus size={14} />
					{t("front:sideNav.scheduleNudge")}
				</a>
				<SendouButton
					icon={<X size={14} />}
					variant="minimal"
					size="miniscule"
					class={styles.dismissButton}
					aria-label={t("front:sideNav.scheduleNudge.dismiss")}
					onClick={dismiss}
				/>
			</div>
		</Show>
	);
}
