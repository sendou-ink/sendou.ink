import { dataUrlToImageBuffer } from "~/features/img-upload/image-bytes.server";
import { uploadImmutableToS3 } from "~/features/img-upload/s3.server";
import { shortNanoid } from "~/utils/id";
import { invariant } from "~/utils/invariant";
import { smallImageFileName } from "~/utils/urls";

const ALLOWED_ART_IMAGE_EXTENSIONS = ["png", "jpeg", "webp"] as const;

/** Uploads the full image and its `<name>-small.<ext>` thumbnail ({@link smallImageFileName}); returns the full image's file name. */
export async function uploadArtImage({
	dataUrl,
	thumbnailDataUrl,
}: {
	dataUrl: string;
	thumbnailDataUrl: string;
}): Promise<string> {
	const image = dataUrlToImageBuffer(dataUrl, ALLOWED_ART_IMAGE_EXTENSIONS);
	const thumbnail = dataUrlToImageBuffer(
		thumbnailDataUrl,
		ALLOWED_ART_IMAGE_EXTENSIONS,
	);

	invariant(
		image.extension === thumbnail.extension,
		"Art image and its thumbnail are of a different format",
	);

	const fileName = `art-${Temporal.Now.instant().epochMilliseconds}-${shortNanoid()}.${image.extension}`;
	const contentType = `image/${image.extension}`;

	await Promise.all([
		uploadImmutableToS3({ key: fileName, body: image.buffer, contentType }),
		uploadImmutableToS3({
			key: smallImageFileName(fileName),
			body: thumbnail.buffer,
			contentType,
		}),
	]);

	return fileName;
}
