import { dynamic, type JSX } from "@solidjs/web";
import { createSignal, isStatic, omit, onSettled, Show } from "solid-js";
import { Check, type LucideIcon, Minus, X } from "~/components/icons/lucide";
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

const SENTIMENT_ICON: Record<Sentiment, LucideIcon> = {
	POSITIVE: Check,
	NEUTRAL: Minus,
	NEGATIVE: X,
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

const BADGE_PROPS = ["sentiment", "withStatus", "status", "onPress"] as const;

/**
 * A user's avatar (or a team's image via `url`, or an identicon). Opt-in per call site, it overlays the
 * viewer's private note `sentiment` badge on the bottom-left and the user's status dot on the bottom-right:
 * live with `withStatus` (offline until known, none for a logged out viewer), or a known `status` as is.
 * `onPress` makes the avatar a button kept out of the tab order, so only use it as a shortcut to an action
 * also available elsewhere.
 */
export function Avatar(
	props: {
		user?: Pick<CommonUser, "id" | "avatar">;
		url?: string | null;
		identiconInput?: string;
		class?: string;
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
	} & Omit<
		JSX.ImgHTMLAttributes<HTMLImageElement>,
		"class" | "alt" | "loading" | "src" | "width" | "height"
	>,
) {
	const rest = omit(
		props,
		"user",
		"url",
		"identiconInput",
		"size",
		"class",
		"alt",
		"loading",
		"sentiment",
		"withStatus",
		"status",
		"onPress",
	);
	const [isErrored, setIsErrored] = createSignal(false);
	let img!: HTMLImageElement;

	const fallBackIfErrored = () => {
		// a client-mounted <img> can still be detached, where it reads as complete with no width,
		// and Firefox fires "error" for a lazy one it has not loaded yet
		if (img.isConnected && img.complete && img.naturalWidth === 0) {
			setIsErrored(true);
		}
	};

	// an <img> can finish loading (and fail) before hydration attaches onError, so that
	// error is missed — re-check on mount and fall back manually so SSR'd avatars still heal
	onSettled(fallBackIfErrored);

	const alt = () => props.alt ?? "";
	const identiconSource = () =>
		props.identiconInput ?? (props.user ? String(props.user.id) : "unknown");

	const isLarge = () => dimensions[props.size] > SMALL_COPY_MAX_DISPLAY_PX;

	const userAvatarUrl = () =>
		props.user?.avatar
			? avatarUrl(props.user.avatar, isLarge() ? "lg" : "sm")
			: undefined;

	const imageUrl = () =>
		props.url
			? isLarge()
				? props.url
				: smallImageUrl(props.url)
			: userAvatarUrl();

	const src = () => {
		const url = imageUrl();
		return url && !isErrored() ? url : generateIdenticon(identiconSource());
	};

	const image = () => (
		<div class={[styles.avatarWrapper, props.class]}>
			<img
				ref={img}
				alt={alt()}
				title={alt() ? alt() : undefined}
				width={dimensions[props.size]}
				height={dimensions[props.size]}
				loading={props.loading ?? "lazy"}
				// after `loading`: attributes are set in this order, and an image not lazy yet starts loading at once
				src={src()}
				onError={fallBackIfErrored}
				{...rest}
			/>
		</div>
	);

	// most avatars are written without any badge prop and so can never get one: nothing reactive is set up for them
	const isNeverBadged = BADGE_PROPS.every(
		(key) => isStatic(props, key) && !props[key],
	);
	if (isNeverBadged) return image();

	const user = useUser();
	const isPressFixed = isStatic(props, "onPress");
	const watchedUserId = () =>
		props.withStatus && !props.status && user() ? props.user?.id : undefined;
	const isBadged = () =>
		Boolean(
			props.sentiment ||
				props.status ||
				watchedUserId() !== undefined ||
				props.onPress,
		);

	return (
		<Show when={isBadged()} fallback={image()}>
			<BadgedAvatar
				badgeSize={BADGE_SIZE[props.size]}
				sentiment={props.sentiment}
				status={props.status}
				watchedUserId={watchedUserId()}
				onPress={props.onPress}
				isPressFixed={isPressFixed}
			>
				{image()}
			</BadgedAvatar>
		</Show>
	);
}

function BadgedAvatar(props: {
	badgeSize: StatusDotSize;
	sentiment?: Sentiment | null;
	status?: PresenceStatus;
	watchedUserId?: number;
	onPress?: () => void;
	/** Whether `onPress` can never change between set and unset. */
	isPressFixed: boolean;
	children: JSX.Element;
}) {
	const [element, setElement] = createSignal<HTMLElement | undefined>(
		undefined,
		{ ownedWrite: true },
	);
	// only users on or near the screen are watched, so long lists stay under the watch cap
	const isNearViewport = useIsNearViewport(() =>
		props.watchedUserId === undefined ? null : element(),
	);
	const watchedStatus = usePresence(() => props.watchedUserId, {
		watch: isNearViewport,
	});
	const status = (): PresenceStatus | undefined =>
		props.status ??
		watchedStatus() ??
		(props.watchedUserId === undefined ? undefined : "OFFLINE");

	const Wrapper = dynamic(() => (props.onPress ? "button" : "div"), {
		static: props.isPressFixed,
	});

	return (
		<Wrapper
			ref={setElement}
			type={props.onPress ? "button" : undefined}
			class={[styles.badged, { [styles.pressable]: Boolean(props.onPress) }]}
			onClick={() => props.onPress?.()}
			tabindex={props.onPress ? -1 : undefined}
		>
			{props.children}
			<Show when={props.sentiment}>
				{(sentiment) => (
					<SentimentBadge sentiment={sentiment()} size={props.badgeSize} />
				)}
			</Show>
			<Show when={status()}>
				{(shownStatus) => (
					<StatusDot
						status={shownStatus()}
						size={props.badgeSize}
						class={styles.status}
					/>
				)}
			</Show>
		</Wrapper>
	);
}

function SentimentBadge(props: { sentiment: Sentiment; size: StatusDotSize }) {
	const Icon = dynamic(() => SENTIMENT_ICON[props.sentiment]);

	return (
		<span
			class={[
				styles.sentiment,
				SENTIMENT_SIZE_CLASS[props.size],
				SENTIMENT_CLASS[props.sentiment],
			]}
			aria-hidden="true"
		>
			<Icon />
		</span>
	);
}
