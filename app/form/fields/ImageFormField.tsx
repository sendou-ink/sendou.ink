import { createMemo, createSignal, createUniqueId, Show } from "solid-js";
import { Dropzone, DropzoneAction } from "~/components/Dropzone";
import { SendouButton } from "~/components/elements/Button";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { logger } from "~/utils/logger";
import * as ImageCrop from "../image-crop/ImageCrop";
import { ImageCropDialog } from "../image-crop/ImageCropDialog";
import {
	type ImageFieldValue,
	resolveImageFieldDimensions,
} from "../image-field";
import type { FormFieldProps } from "../types";
import { ariaAttributes, labelId } from "../utils";
import {
	FormFieldGroup,
	FormFieldWrapper,
	useTranslatedTexts,
} from "./FormFieldWrapper";
import styles from "./ImageFormField.module.css";

const IMAGE_QUALITY = 0.8;
const DROPZONE_ACTION_TAG_REGEX = /<action>(.*?)<\/action>/;

type ImageFormFieldProps = Omit<FormFieldProps<"image">, "onBlur"> & {
	value: ImageFieldValue;
	onChange: (value: ImageFieldValue) => void;
	/** Blocks picking a new image. An image already there can still be removed, e.g. a lapsed supporter's custom avatar. */
	disabled?: boolean;
	readOnly?: boolean;
};

interface PickedImage {
	url: string;
	image: HTMLImageElement;
}

export function ImageFormField(props: ImageFormFieldProps) {
	const id = createUniqueId();
	const [processingError, setProcessingError] = createSignal<string>();
	const [pickedImage, setPickedImage] = createSignal<PickedImage | null>(null);
	const { t } = useTranslation(["common", "forms"]);
	const resolvedDimensions = createMemo(() =>
		resolveImageFieldDimensions(props.dimensions),
	);

	const { translatedBottomText } = useTranslatedTexts({
		bottomText: () =>
			props.bottomText ??
			(props.autoValidate ? undefined : "forms:bottomTexts.imageModeration"),
	});
	const bottomTextsJoined = createMemo(() =>
		[
			t("forms:bottomTexts.imageDimensions", {
				width: resolvedDimensions().width,
				height: resolvedDimensions().height,
			}),
			translatedBottomText(),
		]
			.filter(Boolean)
			.join(" "),
	);

	const previewUrl = () =>
		props.value?.type === "EXISTING"
			? props.value.url
			: props.value?.type === "NEW"
				? props.value.dataUrl
				: null;

	const handleFile = async (file: File) => {
		setProcessingError(undefined);

		try {
			setPickedImage(await loadImage(file));
		} catch (err) {
			logger.error(err);
			setProcessingError("forms:errors.imageProcessingFailed");
		}
	};

	const closeCropDialog = () => {
		const picked = pickedImage();
		if (picked) URL.revokeObjectURL(picked.url);
		setPickedImage(null);
	};

	const handleCropApply = async (crop: ImageCrop.Crop) => {
		const picked = pickedImage();
		if (!picked) return;

		try {
			const dataUrl = await cropToDataUrl(
				picked.image,
				crop,
				resolvedDimensions(),
			);
			props.onChange({ type: "NEW", dataUrl });
		} catch (err) {
			logger.error(err);
			setProcessingError("forms:errors.imageProcessingFailed");
		}
		closeCropDialog();
	};

	const displayedError = () => processingError() ?? props.error;
	const fieldAria = () =>
		ariaAttributes({
			name: props.name,
			error: displayedError(),
			bottomText: bottomTextsJoined(),
		});

	const isBanner = () =>
		props.dimensions === "thick-banner" ||
		(typeof props.dimensions === "object" &&
			props.dimensions.width > props.dimensions.height);

	const dropzonePrompt = createMemo(() => {
		const text = t("forms:imageDropzone");
		const match = DROPZONE_ACTION_TAG_REGEX.exec(text);
		if (!match) return { before: text, action: null, after: "" };

		return {
			before: text.slice(0, match.index),
			action: match[1],
			after: text.slice(match.index + match[0].length),
		};
	});

	return (
		<FormFieldWrapper
			id={id}
			name={props.name}
			label={props.label}
			error={displayedError()}
			bottomText={bottomTextsJoined()}
			isGroup={Boolean(props.value)}
		>
			{props.value ? (
				<FormFieldGroup
					labelledBy={props.label ? labelId(id) : undefined}
					name={props.name}
					error={displayedError()}
					bottomText={bottomTextsJoined()}
					class="stack sm items-start"
				>
					{previewUrl() ? (
						<img
							src={previewUrl() ?? undefined}
							alt=""
							class={[styles.preview, { [styles.banner]: isBanner() }]}
						/>
					) : null}
					<SendouButton
						variant="minimal-destructive"
						size="small"
						onClick={() => props.onChange(null)}
						isDisabled={props.readOnly}
					>
						{t("common:actions.remove")}
					</SendouButton>
				</FormFieldGroup>
			) : (
				<div class="stack sm items-start">
					<Dropzone
						id={id}
						accept="image/png, image/jpeg, image/webp"
						onFile={handleFile}
						disabled={props.disabled}
						aria-describedby={fieldAria()["aria-describedby"]}
						aria-invalid={fieldAria()["aria-invalid"]}
						aria-errormessage={fieldAria()["aria-errormessage"]}
					>
						{dropzonePrompt().before}
						{dropzonePrompt().action !== null ? (
							<DropzoneAction>{dropzonePrompt().action}</DropzoneAction>
						) : null}
						{dropzonePrompt().after || null}
					</Dropzone>
				</div>
			)}
			<Show when={pickedImage()}>
				{(picked) => (
					<ImageCropDialog
						imageUrl={picked().url}
						imageSize={{
							width: picked().image.naturalWidth,
							height: picked().image.naturalHeight,
						}}
						aspectRatio={
							resolvedDimensions().width / resolvedDimensions().height
						}
						shape={isBanner() ? "rounded" : "circle"}
						onApply={handleCropApply}
						onClose={closeCropDialog}
					/>
				)}
			</Show>
		</FormFieldWrapper>
	);
}

function loadImage(file: File) {
	const url = URL.createObjectURL(file);
	const image = new Image();
	image.src = url;

	return image.decode().then(
		() => ({ url, image }),
		(err) => {
			URL.revokeObjectURL(url);
			throw err;
		},
	);
}

/** Draws the cropped part of `image` at exactly `width`x`height` as webp (png where the browser can't encode webp). */
async function cropToDataUrl(
	image: HTMLImageElement,
	crop: ImageCrop.Crop,
	{ width, height }: { width: number; height: number },
) {
	const imageSize = { width: image.naturalWidth, height: image.naturalHeight };
	const visible = ImageCrop.sourceRect(crop, {
		imageSize,
		aspectRatio: width / height,
	});
	const oriented = ImageCrop.orientedSize(imageSize, crop.rotation);

	const canvas = document.createElement("canvas");
	canvas.width = width;
	canvas.height = height;

	const context = canvas.getContext("2d");
	if (!context) throw new Error("Canvas 2D context not available");

	context.imageSmoothingQuality = "high";
	context.translate(width / 2, height / 2);
	context.scale(width / visible.width, width / visible.width);
	context.translate(
		-(visible.x + visible.width / 2) + oriented.width / 2,
		-(visible.y + visible.height / 2) + oriented.height / 2,
	);
	context.rotate((crop.rotation * Math.PI) / 180);
	context.drawImage(image, -imageSize.width / 2, -imageSize.height / 2);

	const blob = await new Promise<Blob | null>((resolve) =>
		canvas.toBlob(resolve, "image/webp", IMAGE_QUALITY),
	);
	if (!blob) throw new Error("Failed to encode cropped image");

	return new Promise<string>((resolve, reject) => {
		const reader = new FileReader();
		reader.onload = () => resolve(reader.result as string);
		reader.onerror = () => reject(new Error("Failed to read cropped image"));
		reader.readAsDataURL(blob);
	});
}
