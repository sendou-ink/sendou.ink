import Compressor from "compressorjs";
import { X } from "lucide-react";
import * as React from "react";
import { Trans, useTranslation } from "react-i18next";
import * as R from "remeda";
import { Dropzone, DropzoneAction } from "~/components/Dropzone";
import { SendouButton } from "~/components/elements/Button";
import type { CustomFieldRenderProps } from "~/form";
import { FormFieldWrapper } from "~/form/fields/FormFieldWrapper";
import { ariaAttributes } from "~/form/utils";
import { logger } from "~/utils/logger";
import { HELPDESK_POST } from "../helpdesk-constants";
import { HELPDESK_IMAGE_MAX_DATA_URL_LENGTH } from "../helpdesk-schemas";
import styles from "./HelpdeskImagesFormField.module.css";

const IMAGE_QUALITY = 0.8;

/** Picks the images of a request, each downscaled and re-encoded in the browser to a data URL. */
export function HelpdeskImagesFormField({
	name,
	value,
	onChange,
	error,
	disabled,
	maxCount = HELPDESK_POST.IMAGES_MAX_COUNT,
}: CustomFieldRenderProps<string[]> & {
	/** How many may be picked, fewer than the request's maximum when it has images already. */
	maxCount?: number;
}) {
	const id = React.useId();
	const { t } = useTranslation(["helpdesk", "forms"]);
	const [pickError, setPickError] = React.useState<string>();
	const [isProcessing, setIsProcessing] = React.useState(false);

	const addFiles = async (files: File[]) => {
		setPickError(undefined);
		setIsProcessing(true);

		try {
			const dataUrls = await Promise.all(
				files.slice(0, maxCount - value.length).map(compressToDataUrl),
			);

			if (
				dataUrls.some(
					(dataUrl) => dataUrl.length > HELPDESK_IMAGE_MAX_DATA_URL_LENGTH,
				)
			) {
				setPickError("forms:errors.imageTooLarge");
				return;
			}

			onChange(R.unique([...value, ...dataUrls]));
		} catch (err) {
			logger.error(err);
			setPickError("forms:errors.imageProcessingFailed");
		} finally {
			setIsProcessing(false);
		}
	};

	const displayedError = pickError ?? error;
	const bottomText =
		maxCount === HELPDESK_POST.IMAGES_MAX_COUNT
			? t("forms:bottomTexts.helpdeskImages", { count: maxCount })
			: t("forms:bottomTexts.helpdeskMoreImages");
	const fieldAria = ariaAttributes({
		name,
		error: displayedError,
		bottomText,
	});

	return (
		<FormFieldWrapper
			id={id}
			name={name}
			label="forms:labels.helpdeskImages"
			error={displayedError}
			bottomText={bottomText}
			valueLimits={{ current: value.length, max: maxCount }}
		>
			{value.length > 0 ? (
				<ul className={styles.previews}>
					{value.map((dataUrl, index) => (
						<li key={dataUrl} className={styles.preview}>
							<img src={dataUrl} alt="" />
							<SendouButton
								variant="primary"
								size="miniscule"
								shape="circle"
								icon={<X />}
								className={styles.remove}
								isDisabled={disabled}
								onClick={() => onChange(value.filter((_, i) => i !== index))}
								aria-label={t("helpdesk:form.removeImage", {
									number: index + 1,
								})}
							/>
						</li>
					))}
				</ul>
			) : null}
			{value.length < maxCount ? (
				<Dropzone
					id={id}
					multiple
					accept="image/png, image/jpeg, image/webp"
					onFiles={addFiles}
					disabled={disabled || isProcessing}
					aria-describedby={fieldAria["aria-describedby"]}
					aria-invalid={fieldAria["aria-invalid"]}
					aria-errormessage={fieldAria["aria-errormessage"]}
				>
					<Trans
						t={t}
						i18nKey="forms:imageDropzone"
						components={{ action: <DropzoneAction /> }}
					/>
				</Dropzone>
			) : null}
		</FormFieldWrapper>
	);
}

/** Webp, or jpeg in browsers whose canvas can't encode webp (they silently hand back png). */
async function compressToDataUrl(file: File) {
	const webp = await compress(file, "image/webp");
	const blob =
		webp.type === "image/webp" ? webp : await compress(file, "image/jpeg");

	return new Promise<string>((resolve, reject) => {
		const reader = new FileReader();
		reader.onload = () => resolve(reader.result as string);
		reader.onerror = () => reject(new Error("Failed to read image"));
		reader.readAsDataURL(blob);
	});
}

function compress(file: File, mimeType: string) {
	return new Promise<Blob>((resolve, reject) => {
		// biome-ignore lint/correctness/noUnusedInstantiation: Compressor does its work through the success/error callbacks
		new Compressor(file, {
			mimeType,
			// the original could be a format the server doesn't take
			strict: false,
			quality: IMAGE_QUALITY,
			maxWidth: HELPDESK_POST.IMAGE_MAX_DIMENSION_PX,
			maxHeight: HELPDESK_POST.IMAGE_MAX_DIMENSION_PX,
			success: resolve,
			error: reject,
		});
	});
}
