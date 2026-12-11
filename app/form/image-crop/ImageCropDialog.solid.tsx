// twin-of: ImageCropDialog.tsx@0e411bb168fc
import { createEffect, createMemo, createSignal } from "solid-js";
import { SendouButton } from "~/components/elements/Button";
import { SendouDialog } from "~/components/elements/Dialog";
import { Image, RotateCw } from "~/components/icons/lucide";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { attachCropGestures } from "./crop-gestures";
import * as ImageCrop from "./ImageCrop";
import styles from "./ImageCropDialog.module.css";

const ZOOM_SLIDER_STEP = 0.01;
const MIN_VIEWPORT_ASPECT_RATIO = 5 / 4;
const VIEWPORT_TO_FRAME_ASPECT_RATIO = 0.8;

interface ImageCropDialogProps {
	imageUrl: string;
	imageSize: ImageCrop.Size;
	aspectRatio: number;
	shape: "circle" | "rounded";
	onApply: (crop: ImageCrop.Crop) => Promise<void>;
	onClose: () => void;
}

/** Discord style editor for a picked image: drag, zoom and rotate it under a frame shaped like the final image. */
export function ImageCropDialog(props: ImageCropDialogProps) {
	const { t } = useTranslation(["common", "forms"]);
	const [crop, setCrop] = createSignal(ImageCrop.initial());
	const [isApplying, setIsApplying] = createSignal(false);
	let viewport: HTMLDivElement | undefined;
	let frame: HTMLDivElement | undefined;

	const bounds = (): ImageCrop.CropBounds => ({
		imageSize: props.imageSize,
		aspectRatio: props.aspectRatio,
	});

	createEffect(
		() => ({
			imageSize: {
				width: props.imageSize.width,
				height: props.imageSize.height,
			},
			aspectRatio: props.aspectRatio,
		}),
		(cropBounds) => {
			if (!viewport) return;

			return attachCropGestures(viewport, {
				onPan: (delta) => {
					const rect = frameRect(frame);
					if (!rect) return;

					setCrop((current) =>
						ImageCrop.pan(current, delta, rect.width, cropBounds),
					);
				},
				onZoom: (factor, anchor) => {
					const rect = frameRect(frame);
					if (!rect) return;

					const anchorFromFrameCenter = anchor
						? {
								x: anchor.x - (rect.left + rect.width / 2),
								y: anchor.y - (rect.top + rect.height / 2),
							}
						: { x: 0, y: 0 };

					setCrop((current) =>
						ImageCrop.zoomAround(
							current,
							current.zoom * factor,
							anchorFromFrameCenter,
							rect.width,
							cropBounds,
						),
					);
				},
			});
		},
	);

	const handleZoomSliderInput = (
		event: InputEvent & { currentTarget: HTMLInputElement },
	) => {
		const rect = frameRect(frame);
		if (!rect) return;

		const zoom = Number(event.currentTarget.value);
		setCrop((current) =>
			ImageCrop.zoomAround(current, zoom, { x: 0, y: 0 }, rect.width, bounds()),
		);
	};

	const handleApply = async () => {
		setIsApplying(true);
		await props.onApply(crop()).finally(() => setIsApplying(false));
	};

	const orientedImage = createMemo(() =>
		ImageCrop.orientedSize(props.imageSize, crop().rotation),
	);
	const visible = createMemo(() => ImageCrop.sourceRect(crop(), bounds()));

	return (
		<SendouDialog
			heading={t("forms:imageCrop.heading")}
			onClose={props.onClose}
			class={styles.dialog}
		>
			<div
				ref={viewport}
				class={styles.viewport}
				tabindex={0}
				role="application"
				aria-label="Image crop area. Drag or use the arrow keys to move the image, + and - to zoom."
				style={{
					"aspect-ratio": String(
						Math.max(
							MIN_VIEWPORT_ASPECT_RATIO,
							props.aspectRatio * VIEWPORT_TO_FRAME_ASPECT_RATIO,
						),
					),
				}}
			>
				<div
					ref={frame}
					class={styles.frame}
					style={{ "--aspect-ratio": String(props.aspectRatio) }}
				>
					<div
						class={styles.orientedImage}
						style={{
							left: `${(-visible().x / visible().width) * 100}%`,
							top: `${(-visible().y / visible().height) * 100}%`,
							width: `${(orientedImage().width / visible().width) * 100}%`,
							height: `${(orientedImage().height / visible().height) * 100}%`,
						}}
					>
						<img
							src={props.imageUrl}
							alt=""
							draggable="false"
							class={[
								styles.image,
								{ [styles.sideways]: crop().rotation % 180 !== 0 },
							]}
							style={{ "--rotation": `${crop().rotation}deg` }}
						/>
					</div>
					<div
						class={[
							styles.frameOutline,
							{ [styles.circle]: props.shape === "circle" },
						]}
					/>
				</div>
			</div>
			<div class={styles.controls}>
				<Image class={styles.zoomOutIcon} aria-hidden="true" />
				<input
					type="range"
					min={1}
					max={ImageCrop.MAX_ZOOM}
					step={ZOOM_SLIDER_STEP}
					value={crop().zoom}
					onInput={handleZoomSliderInput}
					aria-label="Zoom"
				/>
				<Image class={styles.zoomInIcon} aria-hidden="true" />
				<SendouButton
					icon={<RotateCw />}
					variant="minimal"
					shape="circle"
					class={styles.rotateButton}
					aria-label="Rotate"
					onClick={() =>
						setCrop((current) => ImageCrop.rotate(current, bounds()))
					}
				/>
			</div>
			<div class={styles.footer}>
				<SendouButton
					variant="minimal"
					onClick={() => setCrop(ImageCrop.initial())}
				>
					{t("common:actions.reset")}
				</SendouButton>
				<div class="stack horizontal sm">
					<SendouButton variant="outlined" onClick={() => props.onClose()}>
						{t("common:actions.cancel")}
					</SendouButton>
					<SendouButton onClick={handleApply} isPending={isApplying()}>
						{t("common:actions.apply")}
					</SendouButton>
				</div>
			</div>
		</SendouDialog>
	);
}

function frameRect(frame: HTMLDivElement | undefined) {
	return frame?.getBoundingClientRect() ?? null;
}
