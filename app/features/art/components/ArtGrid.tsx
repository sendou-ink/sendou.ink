import clsx from "clsx";
import {
	ChevronLeft,
	ChevronRight,
	ImageOff,
	SquarePen,
	Trash,
	Unlink,
} from "lucide-react";
import * as React from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { Avatar } from "~/components/Avatar";
import { LinkButton, SendouButton } from "~/components/elements/Button";
import { SendouModal } from "~/components/elements/Dialog";
import { FormWithConfirm } from "~/components/FormWithConfirm";
import { Pagination } from "~/components/Pagination";
import { artPage, newArtPage, userArtPage } from "~/features/art/art-urls";
import { useDateTimeFormat } from "~/hooks/intl/useDateTimeFormat";
import { useFormatDistanceToNow } from "~/hooks/intl/useFormatDistanceToNow";
import { useHydrated } from "~/hooks/useHydrated";
import { useLatestRef } from "~/hooks/useLatestRef";
import { usePagination } from "~/hooks/usePagination";
import { useHasPermission } from "~/modules/permissions/hooks";
import { useSearchParam } from "~/modules/search-params/hooks";
import { databaseTimestampToDate } from "~/utils/dates";
import { smallImageFileName, userPage } from "~/utils/urls";
import { ResponsiveMasonry } from "../../../modules/responsive-masonry/components/ResponsiveMasonry";
import { ART_PER_PAGE } from "../art-constants";
import { artGridSearchParams } from "../art-search-params";
import type { ListedArt } from "../art-types";
import * as ArtListing from "../core/ArtListing";
import styles from "./ArtGrid.module.css";

const preloadedImageUrls = new Set<string>();

const SWIPE_MIN_DISTANCE_PX = 50;

/** The art grid of a whole list, paginated on the client. A shared `?big=` link opens the page holding that art. */
export function ArtGrid({
	arts,
	enablePreview = false,
	showUploadDate = false,
}: {
	arts: ListedArt[];
	enablePreview?: boolean;
	showUploadDate?: boolean;
}) {
	const [bigArtId, setBigArtId] = useSearchParam(artGridSearchParams, "big");
	const {
		itemsToDisplay,
		everythingVisible,
		currentPage,
		pagesCount,
		nextPage,
		previousPage,
		setPage,
	} = usePagination({
		items: arts,
		pageSize: ART_PER_PAGE,
		initialPage: ArtListing.pageOf(arts, bigArtId),
	});
	const isHydrated = useHydrated();

	if (!isHydrated) return null;

	const bigArt = arts.find((art) => art.id === bigArtId);

	return (
		<>
			{bigArt ? (
				<BigImageDialog close={() => setBigArtId(null)} art={bigArt} />
			) : null}
			<ArtGridPage
				arts={itemsToDisplay}
				enablePreview={enablePreview}
				showUploadDate={showUploadDate}
				onArtClick={enablePreview ? setBigArtId : undefined}
				pagination={
					everythingVisible
						? null
						: { currentPage, pagesCount, nextPage, previousPage, setPage }
				}
			/>
		</>
	);
}

/** One page of art, already sliced (by the loader, say), with `pagination` leading to the other pages. */
export function ArtGridPage({
	arts,
	pagination,
	enablePreview = false,
	showUploadDate = false,
	onArtClick,
}: {
	arts: ListedArt[];
	/** `null` when there are no other pages */
	pagination: React.ComponentProps<typeof Pagination> | null;
	enablePreview?: boolean;
	showUploadDate?: boolean;
	onArtClick?: (artId: number) => void;
}) {
	const isHydrated = useHydrated();

	if (!isHydrated) return null;

	return (
		<>
			<ResponsiveMasonry>
				{arts.map((art) => (
					<ImagePreview
						key={art.id}
						art={art}
						enablePreview={enablePreview}
						showUploadDate={showUploadDate}
						onClick={onArtClick ? () => onArtClick(art.id) : undefined}
					/>
				))}
			</ResponsiveMasonry>
			{pagination ? (
				<div className="mt-6">
					<Pagination {...pagination} />
				</div>
			) : null}
		</>
	);
}

export function BigImageDialog({
	close,
	art,
	navigation,
}: {
	close: () => void;
	art: Pick<
		ListedArt,
		"url" | "createdAt" | "description" | "tags" | "linkedUsers"
	>;
	/** Moving between the images of a set, with the arrow keys, buttons or by swiping */
	navigation?: {
		index: number;
		count: number;
		onChange: (index: number) => void;
	};
}) {
	const dialogRef = React.useRef<HTMLDialogElement>(null);
	const swipeStartRef = React.useRef<{ x: number; y: number } | null>(null);
	const wasSwipeRef = React.useRef(false);
	const [infoVisible, setInfoVisible] = React.useState(true);
	const { formatter } = useDateTimeFormat({
		year: "numeric",
		month: "numeric",
		day: "numeric",
	});

	const dateText = formatter.format(databaseTimestampToDate(art.createdAt));

	const goTo = (offset: -1 | 1) => {
		if (!navigation) return;

		const index = navigation.index + offset;
		if (index < 0 || index >= navigation.count) return;

		navigation.onChange(index);
	};
	const latestGoTo = useLatestRef(goTo);
	const hasNavigation = Boolean(navigation);

	React.useEffect(() => {
		if (!hasNavigation) return;

		const onKeyDown = (event: KeyboardEvent) => {
			if (event.key === "ArrowLeft") latestGoTo.current(-1);
			if (event.key === "ArrowRight") latestGoTo.current(1);
		};
		window.addEventListener("keydown", onKeyDown);

		return () => window.removeEventListener("keydown", onKeyDown);
	}, [hasNavigation, latestGoTo]);

	const handleClick = (event: React.MouseEvent<HTMLDivElement>) => {
		if (wasSwipeRef.current) {
			wasSwipeRef.current = false;
			return;
		}

		const target = event.target as HTMLElement;
		if (target.closest("a, button")) return;
		if (target.closest("figure") && !deviceCanHover()) {
			setInfoVisible((visible) => !visible);
			return;
		}
		dialogRef.current?.close();
	};

	const handlePointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
		const start = swipeStartRef.current;
		swipeStartRef.current = null;
		if (!start) return;

		const deltaX = event.clientX - start.x;
		const deltaY = event.clientY - start.y;
		if (
			Math.abs(deltaX) < SWIPE_MIN_DISTANCE_PX ||
			Math.abs(deltaX) < Math.abs(deltaY)
		) {
			return;
		}

		wasSwipeRef.current = true;
		goTo(deltaX < 0 ? 1 : -1);
	};

	return (
		<SendouModal
			ref={dialogRef}
			className={styles.lightbox}
			blurredBackdrop
			onClose={close}
			aria-label={art.description || dateText}
		>
			{/* biome-ignore lint/a11y/noStaticElementInteractions: click-anywhere to close, Escape is handled by the dialog */}
			<div
				className={clsx(styles.lightboxBody, {
					[styles.lightboxBodySwipeable]: navigation,
				})}
				onClick={handleClick}
				onPointerDown={
					navigation
						? (event) => {
								wasSwipeRef.current = false;
								swipeStartRef.current = { x: event.clientX, y: event.clientY };
							}
						: undefined
				}
				onPointerUp={navigation ? handlePointerUp : undefined}
			>
				<LightboxFigure
					key={art.url}
					art={art}
					dateText={dateText}
					infoVisible={infoVisible}
				/>
				{navigation && navigation.count > 1 ? (
					<>
						<span className={styles.lightboxCounter}>
							{navigation.index + 1} / {navigation.count}
						</span>
						{navigation.index > 0 ? (
							<button
								type="button"
								className={clsx(styles.lightboxNav, styles.lightboxNavPrevious)}
								onClick={() => goTo(-1)}
								aria-label="Previous image"
							>
								<ChevronLeft />
							</button>
						) : null}
						{navigation.index < navigation.count - 1 ? (
							<button
								type="button"
								className={clsx(styles.lightboxNav, styles.lightboxNavNext)}
								onClick={() => goTo(1)}
								aria-label="Next image"
							>
								<ChevronRight />
							</button>
						) : null}
					</>
				) : null}
			</div>
		</SendouModal>
	);
}

function LightboxFigure({
	art,
	dateText,
	infoVisible,
}: {
	art: Pick<ListedArt, "url" | "description" | "tags" | "linkedUsers">;
	dateText: string;
	infoVisible: boolean;
}) {
	const [imageSettled, imageRef] = useImageSettled();
	const [aspectRatio, placeholderRef] = useImageAspectRatio();
	const { t } = useTranslation(["art"]);

	const imageFailed = aspectRatio === "FAILED";

	return (
		<figure
			className={clsx(styles.lightboxFigure, {
				[styles.lightboxFigureSized]: typeof aspectRatio === "number",
				[styles.lightboxFigureFailed]: imageFailed,
			})}
			style={
				typeof aspectRatio === "number"
					? ({ "--aspect-ratio": aspectRatio } as React.CSSProperties)
					: undefined
			}
		>
			<img
				alt=""
				src={smallImageFileName(art.url)}
				className={styles.lightboxPlaceholder}
				ref={placeholderRef}
				draggable={false}
			/>
			{imageFailed ? (
				<div className={styles.lightboxFailed}>
					<ImageOff />
					{t("art:imageFailed")}
				</div>
			) : (
				<img
					alt=""
					src={art.url}
					className={clsx(styles.lightboxImg, {
						[styles.lightboxImgSettled]: imageSettled,
					})}
					ref={imageRef}
					draggable={false}
				/>
			)}
			<figcaption
				className={clsx(styles.lightboxInfo, {
					[styles.lightboxInfoHidden]: !infoVisible,
				})}
			>
				<time className={styles.lightboxDate}>{dateText}</time>
				{art.description ? (
					<div className={styles.lightboxDescription}>{art.description}</div>
				) : null}
				{art.tags || art.linkedUsers ? (
					<div className={styles.tagsContainer}>
						{art.linkedUsers?.map((user) => (
							<Link
								to={userPage(user)}
								key={user.id}
								className={clsx(styles.dialogTag, styles.dialogTagUser)}
							>
								{user.username}
							</Link>
						))}
						{art.tags?.map((tag) => (
							<Link
								to={artPage(tag.name)}
								key={tag.id}
								className={styles.dialogTag}
							>
								#{tag.name}
							</Link>
						))}
					</div>
				) : null}
			</figcaption>
		</figure>
	);
}

function ImagePreview({
	art,
	onClick,
	enablePreview = false,
	showUploadDate = false,
}: {
	art: ListedArt;
	onClick?: () => void;
	enablePreview?: boolean;
	showUploadDate?: boolean;
}) {
	const canEdit = useHasPermission(art, "EDIT");
	const canUnlink = useHasPermission(art, "UNLINK");
	const [imageSettled, imageRef] = useImageSettled();
	const { t } = useTranslation(["common", "art"]);
	const formatDistanceToNow = useFormatDistanceToNow();

	const image = (
		<img
			alt=""
			src={smallImageFileName(art.url)}
			loading="lazy"
			ref={imageRef}
			className={enablePreview ? styles.thumbnail : undefined}
			data-testid="art-image"
		/>
	);

	const img = onClick ? (
		<button
			type="button"
			onClick={onClick}
			onPointerEnter={() => preloadImage(art.url)}
			className={styles.thumbnailButton}
			aria-label={art.description || t("art:openImage")}
		>
			{image}
		</button>
	) : (
		image
	);

	if (!art.author && canEdit) {
		return (
			<div>
				{img}
				<div
					className={clsx("stack horizontal justify-between mt-2", {
						invisible: !imageSettled,
					})}
				>
					<LinkButton
						to={newArtPage(art.id)}
						size="small"
						variant="outlined"
						icon={<SquarePen />}
					>
						{t("common:actions.edit")}
					</LinkButton>
					<FormWithConfirm
						dialogHeading={t("art:delete.title")}
						fields={[
							["id", art.id],
							["_action", "DELETE_ART"],
						]}
					>
						<SendouButton
							icon={<Trash />}
							variant="destructive"
							size="small"
							testId="delete-art-button"
						/>
					</FormWithConfirm>
				</div>
			</div>
		);
	}
	if (!art.author) return img;

	const uploadDateText = showUploadDate
		? formatDistanceToNow(databaseTimestampToDate(art.createdAt), {
				addSuffix: true,
			})
		: null;

	// whole thing is not a link so we can preview the image
	if (enablePreview) {
		return (
			<div className="min-w-0">
				{img}
				<div
					className={clsx(
						"stack horizontal justify-between items-center",
						canUnlink ? "mt-2" : "mt-1",
					)}
				>
					<Link
						to={userArtPage(art.author, "MADE-BY")}
						className={clsx(
							"stack sm horizontal text-xs items-center min-w-0",
							{
								invisible: !imageSettled,
							},
						)}
					>
						<Avatar user={art.author} size="xxs" />
						<span className="truncate">
							{t("art:madeBy")} {art.author.username}
						</span>
					</Link>
					{uploadDateText ? (
						<div
							className={clsx("text-xs text-lighter whitespace-nowrap", {
								invisible: !imageSettled,
							})}
						>
							{uploadDateText}
						</div>
					) : null}
					{canUnlink ? (
						<FormWithConfirm
							dialogHeading={t("art:unlink.title", {
								username: art.author.username,
							})}
							fields={[
								["id", art.id],
								["_action", "UNLINK_ART"],
							]}
							submitButtonText={t("common:actions.remove")}
						>
							<SendouButton
								icon={<Unlink />}
								variant="destructive"
								size="small"
								testId="unlink-art-button"
							/>
						</FormWithConfirm>
					) : null}
				</div>
			</div>
		);
	}

	return (
		<Link to={userArtPage(art.author, "MADE-BY")} className="min-w-0">
			{img}
			<div className="stack horizontal sm justify-between items-center mt-1">
				<div
					className={clsx("stack sm horizontal text-xs items-center min-w-0", {
						invisible: !imageSettled,
					})}
				>
					<Avatar user={art.author} size="xxs" />
					<span className="truncate">{art.author.username}</span>
				</div>
				{uploadDateText ? (
					<div
						className={clsx("text-xxs text-lighter whitespace-nowrap", {
							invisible: !imageSettled,
						})}
					>
						{uploadDateText}
					</div>
				) : null}
			</div>
		</Link>
	);
}

/**
 * Whether the image has finished loading (or failed to), and the ref to give it.
 *
 * Native listeners rather than `onLoad`/`onError` because React drops those
 * events when the image settles right after mounting, e.g. when it comes from
 * the browser cache.
 */
function useImageSettled() {
	const [imageSettled, setImageSettled] = React.useState(false);

	const imageRef = (image: HTMLImageElement | null) => {
		if (!image) return;
		if (image.complete) {
			setImageSettled(true);
			return;
		}

		const settle = () => setImageSettled(true);
		image.addEventListener("load", settle);
		image.addEventListener("error", settle);

		return () => {
			image.removeEventListener("load", settle);
			image.removeEventListener("error", settle);
		};
	};

	return [imageSettled, imageRef] as const;
}

/**
 * Aspect ratio of the image once it has loaded, "FAILED" if it never will,
 * and the ref to give it.
 */
function useImageAspectRatio() {
	const [aspectRatio, setAspectRatio] = React.useState<
		number | "FAILED" | null
	>(null);

	const imageRef = (image: HTMLImageElement | null) => {
		if (!image) return;

		const measure = () => {
			setAspectRatio(
				image.naturalWidth > 0 && image.naturalHeight > 0
					? image.naturalWidth / image.naturalHeight
					: "FAILED",
			);
		};
		if (image.complete) {
			measure();
			return;
		}

		image.addEventListener("load", measure);
		image.addEventListener("error", measure);

		return () => {
			image.removeEventListener("load", measure);
			image.removeEventListener("error", measure);
		};
	};

	return [aspectRatio, imageRef] as const;
}

/** Touch devices have no hover to reveal the lightbox info with, so a tap on the image toggles it instead. */
function deviceCanHover() {
	return window.matchMedia("(hover: hover)").matches;
}

/** Warms the browser cache so the full-size image is ready by the time the lightbox opens. */
function preloadImage(url: string) {
	if (preloadedImageUrls.has(url)) return;
	preloadedImageUrls.add(url);
	new Image().src = url;
}
