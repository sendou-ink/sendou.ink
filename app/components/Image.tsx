import type { JSX } from "@solidjs/web";
import { omit } from "solid-js";
import type { TierName } from "~/features/mmr/mmr-constants";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type {
	MainWeaponId,
	ModeShortWithSpecial,
	SpecialWeaponId,
	StageId,
	SubWeaponId,
} from "~/modules/in-game-lists/types";
import {
	mainWeaponImageUrl,
	modeImageUrl,
	outlinedFiveStarMainWeaponImageUrl,
	outlinedMainWeaponImageUrl,
	outlinedTenStarMainWeaponImageUrl,
	type SpecialWeaponImageVariant,
	specialWeaponDetailImageUrl,
	specialWeaponHighlightImageUrl,
	specialWeaponImageUrl,
	stageImageUrl,
	subWeaponDetailImageUrl,
	subWeaponHighlightImageUrl,
	subWeaponImageUrl,
	TIER_PLUS_URL,
	tierImageUrl,
} from "~/utils/urls";
import styles from "./Image.module.css";

/** Wider images scale down to fit their container, icons up to this never shrink. */
const MAX_ICON_WIDTH_PX = 64;

interface ImageProps {
	path: string;
	alt: string;
	title?: string;
	class?: string;
	containerClassName?: string;
	width?: number;
	height?: number;
	size?: number;
	style?: JSX.CSSProperties;
	containerStyle?: JSX.CSSProperties;
	testId?: string;
	onClick?: () => void;
	loading?: "lazy" | "eager";
	/** Loads the image in CORS mode, so a canvas can reuse the loaded image and still read its pixels. */
	crossOrigin?: "anonymous";
}

export function Image(props: ImageProps) {
	const width = () => props.size ?? props.width;
	const isScaledToFit = () => (width() ?? 0) > MAX_ICON_WIDTH_PX;

	return (
		// biome-ignore lint/a11y/noStaticElementInteractions: Biome v2 migration
		<div
			title={props.title}
			class={props.containerClassName}
			style={props.containerStyle}
			onClick={() => props.onClick?.()}
		>
			<img
				alt={props.alt}
				class={[props.class, { [styles.scaledToFit]: isScaledToFit() }]}
				width={width()}
				height={props.size ?? props.height}
				style={props.style}
				draggable="false"
				loading={props.loading ?? "lazy"}
				crossorigin={props.crossOrigin}
				// after `loading` and `crossorigin`: attributes are set in this order, and `src` starts the request
				src={`${props.path}.avif`}
				data-testid={props.testId}
			/>
		</div>
	);
}

type WeaponWithStars = {
	weaponSplId: MainWeaponId;
	isFavorite?: boolean | number;
	isTenStar?: boolean | number;
};

type WeaponImageProps = (
	| { weaponSplId: MainWeaponId; weapon?: never }
	| { weapon: WeaponWithStars; weaponSplId?: never }
) & {
	variant?: "badge" | "badge-5-star" | "badge-10-star" | "build";
} & Omit<ImageProps, "path" | "alt">;

function resolveWeaponBadgeVariant(weapon: WeaponWithStars) {
	if (weapon.isFavorite && weapon.isTenStar) return "badge-10-star" as const;
	if (weapon.isFavorite) return "badge-5-star" as const;
	return "badge" as const;
}

export function WeaponImage(props: WeaponImageProps) {
	const { t } = useTranslation(["weapons"]);

	const weaponSplId = () => props.weapon?.weaponSplId ?? props.weaponSplId!;
	const variant = () =>
		props.variant ??
		(props.weapon ? resolveWeaponBadgeVariant(props.weapon) : "badge");
	const name = () => props.title ?? t(`weapons:MAIN_${weaponSplId()}`);
	const path = () => {
		switch (variant()) {
			case "badge":
				return outlinedMainWeaponImageUrl(weaponSplId());
			case "badge-5-star":
				return outlinedFiveStarMainWeaponImageUrl(weaponSplId());
			case "badge-10-star":
				return outlinedTenStarMainWeaponImageUrl(weaponSplId());
			default:
				return mainWeaponImageUrl(weaponSplId());
		}
	};

	// forwarded one by one: a spread of the rest goes through a merged props proxy on every read, and option lists render many
	return (
		<Image
			alt={name()}
			title={name()}
			path={path()}
			class={props.class}
			containerClassName={props.containerClassName}
			width={props.width}
			height={props.height}
			size={props.size}
			style={props.style}
			containerStyle={props.containerStyle}
			testId={props.testId}
			onClick={props.onClick}
			loading={props.loading}
			crossOrigin={props.crossOrigin}
		/>
	);
}

type ModeImageProps = {
	mode: ModeShortWithSpecial;
} & Omit<ImageProps, "path" | "alt">;

export function ModeImage(props: ModeImageProps) {
	const { t } = useTranslation(["game-misc"]);
	const rest = omit(props, "mode", "testId", "title");

	return (
		<Image
			{...rest}
			alt={props.title ?? t(`game-misc:MODE_LONG_${props.mode}`)}
			title={props.title ?? t(`game-misc:MODE_LONG_${props.mode}`)}
			testId={props.testId}
			path={modeImageUrl(props.mode)}
		/>
	);
}

type StageImageProps = {
	stageId: StageId;
	/** Empty for an image decorating the stage's written name. */
	alt?: string;
} & Omit<ImageProps, "path" | "alt" | "title">;

export function StageImage(props: StageImageProps) {
	const { t } = useTranslation(["game-misc"]);
	const rest = omit(props, "stageId", "alt", "testId");

	const name = () => props.alt ?? t(`game-misc:STAGE_${props.stageId}`);

	return (
		<Image
			{...rest}
			alt={name()}
			title={name() || undefined}
			testId={props.testId}
			path={stageImageUrl(props.stageId)}
			height={props.height ?? (props.width ? props.width * 0.5625 : undefined)}
		/>
	);
}

type SubWeaponImageProps = {
	subWeaponId: SubWeaponId;
	alt?: string;
} & Omit<ImageProps, "path" | "alt" | "title">;

export function SubWeaponImage(props: SubWeaponImageProps) {
	const { t } = useTranslation(["weapons"]);
	const rest = omit(
		props,
		"subWeaponId",
		"alt",
		"testId",
		"onClick",
		"loading",
	);

	const name = () => props.alt ?? t(`weapons:SUB_${props.subWeaponId}`);

	return (
		<InkTintedImage
			{...rest}
			alt={name()}
			title={name() || undefined}
			testId={props.testId}
			path={subWeaponImageUrl(props.subWeaponId)}
			detailPath={subWeaponDetailImageUrl(props.subWeaponId)}
			highlightPath={subWeaponHighlightImageUrl(props.subWeaponId)}
		/>
	);
}

type SpecialWeaponImageProps = {
	specialWeaponId: SpecialWeaponId;
	variant?: SpecialWeaponImageVariant;
	alt?: string;
} & Omit<ImageProps, "path" | "alt" | "title">;

export function SpecialWeaponImage(props: SpecialWeaponImageProps) {
	const { t } = useTranslation(["weapons"]);
	const rest = omit(
		props,
		"specialWeaponId",
		"variant",
		"alt",
		"testId",
		"onClick",
		"loading",
	);

	const name = () => props.alt ?? t(`weapons:SPECIAL_${props.specialWeaponId}`);

	return (
		<InkTintedImage
			{...rest}
			alt={name()}
			title={name() || undefined}
			testId={props.testId}
			path={specialWeaponImageUrl(props.specialWeaponId, props.variant)}
			detailPath={specialWeaponDetailImageUrl(
				props.specialWeaponId,
				props.variant,
			)}
			highlightPath={specialWeaponHighlightImageUrl(
				props.specialWeaponId,
				props.variant,
			)}
		/>
	);
}

type InkTintedImageProps = {
	/** Icon whose alpha channel is the silhouette to fill with the accent color. */
	path: string;
	/** Overlay holding the teal parts of the icon. */
	detailPath: string;
	/** Mask of the white parts of the icon, painted in the text color. */
	highlightPath: string;
} & Omit<ImageProps, "path" | "onClick" | "loading">;

function InkTintedImage(props: InkTintedImageProps) {
	return (
		<InkTintedFrame {...props}>
			<span
				class={styles.inkArt}
				style={{
					"mask-image": cssImageUrl(props.path),
					"background-image": cssImageUrl(props.detailPath),
				}}
			/>
			<span
				class={styles.inkHighlight}
				style={{ "mask-image": cssImageUrl(props.highlightPath) }}
			/>
		</InkTintedFrame>
	);
}

/** Image with the same subtle outline sub and special weapon icons have, so light art stays visible on light backgrounds. */
export function OutlinedImage(props: Omit<ImageProps, "onClick" | "loading">) {
	return (
		<InkTintedFrame {...props}>
			<span
				class={styles.outlinedArt}
				style={{ "background-image": cssImageUrl(props.path) }}
			/>
		</InkTintedFrame>
	);
}

/** The outlined `role="img"` box shared by {@link InkTintedImage} and {@link OutlinedImage}, `path` giving the outline's silhouette. */
function InkTintedFrame(
	props: Omit<ImageProps, "onClick" | "loading"> & { children: JSX.Element },
) {
	return (
		<div
			title={props.title}
			class={props.containerClassName}
			style={props.containerStyle}
		>
			<span
				role="img"
				aria-label={props.alt}
				data-testid={props.testId}
				class={[styles.inkTinted, props.class]}
				style={{
					...props.style,
					width: cssPx(props.size ?? props.width),
					height: cssPx(props.size ?? props.height),
					"mask-image": outlineMaskImage(props.path),
				}}
			>
				{props.children}
			</span>
		</div>
	);
}

type TierImageProps = {
	tier: { name: TierName; isPlus: boolean };
} & Omit<ImageProps, "path" | "alt" | "title" | "size" | "height">;

export function TierImage(props: TierImageProps) {
	const title = () => `${props.tier.name}${props.tier.isPlus ? "+" : ""}`;
	const width = () => props.width ?? 200;
	const height = () => width() * 0.8675;

	return (
		<div
			class={[styles.tierContainer, props.class]}
			style={{ width: cssPx(width()) }}
		>
			<Image
				path={tierImageUrl(props.tier.name)}
				width={width()}
				height={height()}
				alt={title()}
				title={title()}
				containerClassName={styles.tierImg}
			/>
			{props.tier.isPlus ? (
				<Image
					path={TIER_PLUS_URL}
					width={width()}
					height={height()}
					alt={title()}
					title={title()}
					containerClassName={styles.tierImg}
				/>
			) : null}
		</div>
	);
}

// set on the properties directly, not via custom properties: Safari re-resolves
// a url() inside var() on every style recalc, revalidating a stale image and
// hiding the masked icon until the response arrives
function cssImageUrl(path: string) {
	return `url("${path}.avif")`;
}

/** One silhouette copy per outline offset of `.inkTinted`'s `mask-position`. */
function outlineMaskImage(path: string) {
	return Array(8).fill(cssImageUrl(path)).join(", ");
}

function cssPx(value: number | undefined) {
	if (value === undefined) return undefined;

	return value === 0 ? "0" : `${value}px`;
}
