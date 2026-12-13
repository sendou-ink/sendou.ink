import clsx from "clsx";
import { Check, Minus, X } from "lucide-react";
import * as React from "react";
import type { Tables } from "~/db/tables";
import { useUser } from "~/features/auth/core/user";
import { usePresence } from "~/features/presence/presence-hooks";
import type { PresenceStatus } from "~/features/presence/presence-types";
import { useIsNearViewport } from "~/hooks/useIsNearViewport";
import { generateIdenticon } from "~/utils/identicon";
import type { CommonUser } from "~/utils/kysely.server";
import { avatarUrl, smallImageUrl } from "~/utils/urls";
import styles from "./Avatar.module.css";
import { StatusDot, type StatusDotSize } from "./StatusDot";

const dimensions = {
	xxxs: 16,
	xxxsm: 20,
	xxs: 24,
	xxsm: 32,
	xs: 36,
	sm: 44,
	xsm: 62,
	md: 81,
	xmd: 94,
	lg: 125,
} as const;

type AvatarSize = keyof typeof dimensions;

/** The small copy is 80px, sharp up to about 2x pixel density at this size. */
const SMALL_COPY_MAX_DISPLAY_PX = dimensions.sm;

type Sentiment = Tables["PrivateUserNote"]["sentiment"];

const SENTIMENT_CLASS: Record<Sentiment, string> = {
	POSITIVE: styles.positive,
	NEUTRAL: styles.neutral,
	NEGATIVE: styles.negative,
};

const SENTIMENT_ICON: Record<Sentiment, React.ReactNode> = {
	POSITIVE: <Check />,
	NEUTRAL: <Minus />,
	NEGATIVE: <X />,
};

const BADGE_SIZE: Record<AvatarSize, StatusDotSize> = {
	xxxs: "xs",
	xxxsm: "xs",
	xxs: "xs",
	xxsm: "sm",
	xs: "sm",
	sm: "sm",
	xsm: "md",
	md: "md",
	xmd: "lg",
	lg: "lg",
};

const SENTIMENT_SIZE_CLASS: Record<StatusDotSize, string> = {
	xs: styles.sentimentXs,
	sm: styles.sentimentSm,
	md: styles.sentimentMd,
	lg: styles.sentimentLg,
};

/**
 * A user's avatar (or a team's image via `url`, or an identicon). Opt-in per call site, it overlays the
 * viewer's private note `sentiment` badge on the bottom-left and the user's status dot on the bottom-right:
 * live with `withStatus` (offline until known, none for a logged out viewer), or a known `status` as is.
 * `onPress` makes the avatar a button kept out of the tab order, so only use it as a shortcut to an action
 * also available elsewhere.
 */
export function Avatar({
	user,
	url,
	identiconInput,
	size = "sm",
	className,
	alt = "",
	loading = "lazy",
	sentiment,
	withStatus,
	status,
	onPress,
	...rest
}: {
	user?: Pick<CommonUser, "id" | "avatar">;
	url?: string | null;
	identiconInput?: string;
	className?: string;
	alt?: string;
	size: AvatarSize;
	loading?: "lazy" | "eager";
	/** The viewer's private note sentiment about the user, shown as a badge. */
	sentiment?: Sentiment | null;
	/** Shows the user's live status dot, watching them while mounted and near the viewport. */
	withStatus?: boolean;
	/** Status to show as is, for one known without watching the user (your own). */
	status?: PresenceStatus;
	onPress?: () => void;
} & React.ButtonHTMLAttributes<HTMLImageElement>) {
	const [isErrored, setIsErrored] = React.useState(false);
	const isLoggedIn = Boolean(useUser());

	// an <img> can finish loading (and fail) before React hydrates and attaches onError, so that
	// error is missed — re-check on mount and fall back manually so SSR'd avatars still heal
	const checkAlreadyErrored = (img: HTMLImageElement | null) => {
		if (img?.complete && img.naturalWidth === 0) setIsErrored(true);
	};

	const identiconSource =
		identiconInput ?? (user ? String(user.id) : "unknown");

	const isLarge = dimensions[size] > SMALL_COPY_MAX_DISPLAY_PX;

	const userAvatarUrl = user?.avatar
		? avatarUrl(user.avatar, isLarge ? "lg" : "sm")
		: undefined;

	const imageUrl = url ? (isLarge ? url : smallImageUrl(url)) : userAvatarUrl;

	const src =
		imageUrl && !isErrored ? imageUrl : generateIdenticon(identiconSource);

	const image = (
		<div className={clsx(styles.avatarWrapper, className)}>
			<img
				ref={checkAlreadyErrored}
				src={src}
				alt={alt}
				title={alt ? alt : undefined}
				width={dimensions[size]}
				height={dimensions[size]}
				loading={loading}
				onError={() => setIsErrored(true)}
				{...rest}
			/>
		</div>
	);

	const watchedUserId =
		withStatus && !status && isLoggedIn ? user?.id : undefined;

	if (!sentiment && !status && watchedUserId === undefined && !onPress) {
		return image;
	}

	return (
		<BadgedAvatar
			badgeSize={BADGE_SIZE[size]}
			sentiment={sentiment}
			status={status}
			watchedUserId={watchedUserId}
			onPress={onPress}
		>
			{image}
		</BadgedAvatar>
	);
}

function BadgedAvatar({
	badgeSize,
	sentiment,
	status: knownStatus,
	watchedUserId,
	onPress,
	children,
}: {
	badgeSize: StatusDotSize;
	sentiment?: Sentiment | null;
	status?: PresenceStatus;
	watchedUserId?: number;
	onPress?: () => void;
	children: React.ReactNode;
}) {
	const [element, setElement] = React.useState<HTMLElement | null>(null);
	// only users on or near the screen are watched, so long lists stay under the watch cap
	const isNearViewport = useIsNearViewport(
		watchedUserId === undefined ? null : element,
	);
	const watchedStatus = usePresence(watchedUserId, { watch: isNearViewport });
	const status =
		knownStatus ??
		watchedStatus ??
		(watchedUserId === undefined ? undefined : "OFFLINE");

	const Wrapper = onPress ? "button" : "div";

	return (
		<Wrapper
			ref={setElement}
			type={onPress ? "button" : undefined}
			className={clsx(styles.badged, { [styles.pressable]: onPress })}
			onClick={onPress}
			tabIndex={onPress ? -1 : undefined}
		>
			{children}
			{sentiment ? (
				<span
					className={clsx(
						styles.sentiment,
						SENTIMENT_SIZE_CLASS[badgeSize],
						SENTIMENT_CLASS[sentiment],
					)}
					aria-hidden
				>
					{SENTIMENT_ICON[sentiment]}
				</span>
			) : null}
			{status ? (
				<StatusDot status={status} size={badgeSize} className={styles.status} />
			) : null}
		</Wrapper>
	);
}
