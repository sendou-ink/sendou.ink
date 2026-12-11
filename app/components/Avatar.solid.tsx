// twin-of: Avatar.tsx@614ff68864df
import type { JSX } from "@solidjs/web";
import { createSignal, omit, onSettled } from "solid-js";
import { generateIdenticon } from "~/utils/identicon";
import type { CommonUser } from "~/utils/kysely.server";
import { avatarUrl, smallImageUrl } from "~/utils/urls";
import styles from "./Avatar.module.css";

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

/** The small copy is 80px, sharp up to about 2x pixel density at this size. */
const SMALL_COPY_MAX_DISPLAY_PX = dimensions.sm;

export function Avatar(
	props: {
		user?: Pick<CommonUser, "id" | "avatar">;
		url?: string | null;
		identiconInput?: string;
		class?: string;
		alt?: string;
		size: keyof typeof dimensions;
		loading?: "lazy" | "eager";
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
	);
	const [isErrored, setIsErrored] = createSignal(false);
	let img!: HTMLImageElement;

	// an <img> can finish loading (and fail) before hydration attaches onError, so that
	// error is missed — re-check on mount and fall back manually so SSR'd avatars still heal
	onSettled(() => {
		// a client-mounted <img> may still be detached here, where it reads as complete with no width
		if (img.isConnected && img.complete && img.naturalWidth === 0) {
			setIsErrored(true);
		}
	});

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

	return (
		<div class={[styles.avatarWrapper, props.class]}>
			<img
				ref={img}
				src={src()}
				alt={alt()}
				title={alt() ? alt() : undefined}
				width={dimensions[props.size]}
				height={dimensions[props.size]}
				loading={props.loading ?? "lazy"}
				onError={() => setIsErrored(true)}
				{...rest}
			/>
		</div>
	);
}
