import { basename } from "node:path";
import { Readable } from "node:stream";
import { dataUrlToImageBuffer } from "~/features/img-upload/image-bytes.server";
import { uploadStreamToS3 } from "~/features/img-upload/s3.server";
import { shortNanoid } from "~/utils/id";
import { invariant } from "~/utils/invariant";

/** Uploads the images attached to a new post, returning their file names in the same order. */
export function uploadPostImages(dataUrls: string[]): Promise<string[]> {
	return Promise.all(
		dataUrls.map(async (dataUrl) => {
			const { buffer, extension } = dataUrlToImageBuffer(dataUrl, [
				"webp",
				"jpeg",
			]);

			const uploadedLocation = await uploadStreamToS3(
				Readable.from(buffer),
				`helpdesk-${Date.now()}-${shortNanoid()}.${extension}`,
			);
			invariant(uploadedLocation, "Helpdesk image upload failed");

			return basename(uploadedLocation);
		}),
	);
}
