import { dynamic, type JSX } from "@solidjs/web";
import { isStatic } from "solid-js";
import { Check, type LucideIcon, Minus, X } from "~/components/icons/lucide";
import type { Tables } from "~/db/tables";
import styles from "./NoteAvatar.module.css";

type Sentiment = Tables["PrivateUserNote"]["sentiment"];

const BADGE_CLASS: Record<Sentiment, string> = {
	POSITIVE: styles.positive,
	NEUTRAL: styles.neutral,
	NEGATIVE: styles.negative,
};

const BADGE_ICON: Record<Sentiment, LucideIcon> = {
	POSITIVE: Check,
	NEUTRAL: Minus,
	NEGATIVE: X,
};

const SIZE_CLASS = {
	xs: styles.badgeXs,
	sm: styles.badgeSm,
	md: styles.badgeMd,
	lg: styles.badgeLg,
} as const;

/**
 * Overlays a sentiment badge (check / cross / dash) on the bottom-left of the wrapped avatar;
 * `size` matches the avatar. `onClick` is kept out of the tab order, so only use it as a shortcut
 * to an action also available elsewhere.
 */
export function NoteAvatar(props: {
	sentiment?: Sentiment | null;
	size?: keyof typeof SIZE_CLASS;
	class?: string;
	onClick?: () => void;
	children: JSX.Element;
}) {
	const Wrapper = dynamic(() => (props.onClick ? "button" : "div"), {
		static: isStatic(props, "onClick"),
	});
	const BadgeIcon = dynamic(() =>
		props.sentiment ? BADGE_ICON[props.sentiment] : null,
	);

	return (
		<Wrapper
			type={props.onClick ? "button" : undefined}
			class={[
				styles.wrapper,
				props.class,
				{ [styles.clickable]: Boolean(props.onClick) },
			]}
			onClick={() => props.onClick?.()}
			tabindex={props.onClick ? -1 : undefined}
		>
			{props.children}
			{props.sentiment ? (
				<span
					class={[
						styles.badge,
						SIZE_CLASS[props.size ?? "md"],
						BADGE_CLASS[props.sentiment],
					]}
					aria-hidden="true"
				>
					<BadgeIcon />
				</span>
			) : null}
		</Wrapper>
	);
}
