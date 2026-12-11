// twin-of: ArtImageFormField.tsx@b83faad35298
import Compressor from "compressorjs";
import { createSignal, createUniqueId, Show } from "solid-js";
import { imageExtensionFromMagicBytes } from "~/features/img-upload/image-signature";
import type { CustomFieldRenderProps } from "~/form";
import { FormFieldWrapper } from "~/form/fields/FormFieldWrapper";
import { ariaAttributes } from "~/form/utils";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { logger } from "~/utils/logger";
import { smallImageFileName } from "~/utils/urls";
import { ART } from "../art-constants";
import {
	ART_IMAGE_TOO_LARGE_ERROR,
	type ArtImageValue,
	isArtImageTooLarge,
} from "../art-image";
import styles from "./ArtImageFormField.module.css";

type ArtImageFormFieldProps = Omit<
	CustomFieldRenderProps<ArtImageValue>,
	"name"
>;

/**
 * Produces the full image (aspect ratio and format preserved) and a thumbnail as data URLs for
 * `SendouForm`'s JSON submit. Uploaded art can't be swapped, so `EXISTING` renders a plain preview.
 */
export function ArtImageFormField(props: ArtImageFormFieldProps) {
	const id = createUniqueId();
	const [pickError, setPickError] = createSignal<string>();
	const { t } = useTranslation(["common"]);

	const handleFileChange = async (
		event: Event & { currentTarget: HTMLInputElement },
	) => {
		setPickError(undefined);

		const uploadedFile = event.currentTarget.files?.[0];
		if (!uploadedFile) {
			props.onChange(null);
			return;
		}

		try {
			const formatOptions = await compressorFormatOptions(uploadedFile);
			const [dataUrl, thumbnailDataUrl] = await Promise.all([
				compressToDataUrl(uploadedFile, formatOptions),
				compressToDataUrl(uploadedFile, {
					...formatOptions,
					maxWidth: ART.THUMBNAIL_WIDTH,
				}),
			]);

			if (isArtImageTooLarge({ dataUrl, thumbnailDataUrl })) {
				setPickError(ART_IMAGE_TOO_LARGE_ERROR);
				props.onChange(null);
				return;
			}

			props.onChange({ type: "NEW", dataUrl, thumbnailDataUrl });
		} catch (err) {
			logger.error(err);
			setPickError("forms:errors.imageProcessingFailed");
			props.onChange(null);
		}
	};

	const existingUrl = () =>
		props.value?.type === "EXISTING" ? props.value.url : null;
	const newImageDataUrl = () =>
		props.value?.type === "NEW" ? props.value.dataUrl : null;

	return (
		<Show
			when={existingUrl()}
			fallback={
				<FormFieldWrapper
					id={id}
					name="img"
					label={t("common:upload.imageToUpload")}
					error={pickError() ?? props.error}
					required
				>
					<div class="stack sm items-start">
						<input
							id={id}
							type="file"
							accept="image/png, image/jpeg, image/jpg, image/webp"
							onChange={handleFileChange}
							{...ariaAttributes({
								name: "img",
								error: pickError() ?? props.error,
								required: true,
							})}
						/>
						{newImageDataUrl() ? (
							<img
								src={newImageDataUrl()!}
								alt=""
								class={[styles.preview, "rounded"]}
							/>
						) : null}
					</div>
				</FormFieldWrapper>
			}
		>
			{(url) => <img src={smallImageFileName(url())} alt="" />}
		</Show>
	);
}

/** Compressor may pass the original bytes through under the extension-derived `file.type`, so target the real format to force a re-encode when they disagree (e.g. a GIF named `.png`). */
async function compressorFormatOptions(
	file: File,
): Promise<Compressor.Options> {
	const extension = imageExtensionFromMagicBytes(
		new Uint8Array(await file.slice(0, 16).arrayBuffer()),
	);

	if (!extension || extension === "gif") {
		return { mimeType: "image/png", strict: false };
	}

	return { mimeType: `image/${extension}` };
}

function compressToDataUrl(
	file: File,
	options: Compressor.Options,
): Promise<string> {
	return new Promise((resolve, reject) => {
		// biome-ignore lint/correctness/noUnusedInstantiation: Compressor does its work through the success/error callbacks
		new Compressor(file, {
			...options,
			success(result) {
				const reader = new FileReader();
				reader.onload = () => resolve(reader.result as string);
				reader.onerror = () =>
					reject(new Error("Failed to read compressed image"));
				reader.readAsDataURL(result);
			},
			error: reject,
		});
	});
}
