import type { PresenceStatus } from "~/features/presence/presence-types";
import { useTranslation } from "~/modules/i18n/useTranslation";
import styles from "./StatusDot.module.css";

const CIRCLE = "M0 8a8 8 0 1 0 16 0a8 8 0 1 0-16 0Z";

// each status has its own shape, so they can be told apart without seeing the color
const SHAPE_PATH: Record<PresenceStatus, string> = {
	// a ring around a dot, like a record button
	STREAMING: `${CIRCLE}M2.5 8a5.5 5.5 0 1 0 11 0a5.5 5.5 0 1 0-11 0ZM5 8a3 3 0 1 0 6 0a3 3 0 1 0-6 0Z`,
	FREE_TO_PLAY: `${CIRCLE}M6 4.5v7l5.5-3.5Z`,
	ONLINE: CIRCLE,
	// the circle with a circle of radius 6 centered at (4, 4) cut out of it
	IDLE: "M8.49 0.01A8 8 0 1 1 0.01 8.49A6 6 0 0 0 8.49 0.01Z",
	OFFLINE: `${CIRCLE}M4 8a4 4 0 1 0 8 0a4 4 0 1 0-8 0Z`,
};

const STATUS_CLASS: Record<PresenceStatus, string> = {
	STREAMING: styles.streaming,
	FREE_TO_PLAY: styles.freeToPlay,
	ONLINE: styles.online,
	IDLE: styles.idle,
	OFFLINE: styles.offline,
};

const SIZE_CLASS = {
	xs: styles.xs,
	sm: styles.sm,
	md: styles.md,
	lg: styles.lg,
} as const;

export type StatusDotSize = keyof typeof SIZE_CLASS;

/** A user's site status as a dot whose shape and color tell it, with a tooltip and an accessible label naming it. */
export function StatusDot(props: {
	status: PresenceStatus;
	size?: StatusDotSize;
	class?: string;
}) {
	const { t } = useTranslation(["common"]);
	const label = () => t(`common:presence.${props.status}`);

	return (
		<span
			class={[
				styles.dot,
				SIZE_CLASS[props.size ?? "md"],
				STATUS_CLASS[props.status],
				props.class,
			]}
			role="img"
			aria-label={label()}
			title={label()}
			data-status={props.status}
		>
			<svg viewBox="0 0 16 16" aria-hidden="true">
				<path d={SHAPE_PATH[props.status]} fill-rule="evenodd" />
			</svg>
		</span>
	);
}
