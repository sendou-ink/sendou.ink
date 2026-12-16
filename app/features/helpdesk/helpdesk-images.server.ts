import { basename } from "node:path";
import { Readable } from "node:stream";
import { dataUrlToImageBuffer } from "~/features/img-upload/image-bytes.server";
import { uploadStreamToS3 } from "~/features/img-upload/s3.server";
import { shortNanoid } from "~/utils/id";
import { invariant } from "~/utils/invariant";
import { logger } from "~/utils/logger";
import { errorToast } from "~/utils/remix.server";

/**
 * Uploads the images attached to a new post or added to one, returning their file names in the same order.
 * @throws {Response} an error toast when an image isn't one or the upload fails, so the form keeps what was picked.
 */
export async function uploadPostImages(dataUrls: string[]): Promise<string[]> {
	try {
		return await Promise.all(dataUrls.map(uploadPostImage));
	} catch (error) {
		logger.error("Helpdesk image upload failed", error);
		errorToast("Couldn't upload the images, try again or send without them");
	}
}

async function uploadPostImage(dataUrl: string) {
	const { buffer, extension } = dataUrlToImageBuffer(dataUrl, ["webp", "jpeg"]);

	const uploadedLocation = await uploadStreamToS3(
		Readable.from(buffer),
		`helpdesk-${Date.now()}-${shortNanoid()}.${extension}`,
	);
	invariant(uploadedLocation, "Helpdesk image upload failed");

	return basename(uploadedLocation);
}
