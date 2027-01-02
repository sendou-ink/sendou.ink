import sharp from "sharp";

/** A plain red image as the data URL an `image()` field holds for a newly picked file. */
export async function imageDataUrl(extension: "webp" | "png") {
	const image = await sharp({
		create: { width: 100, height: 100, channels: 3, background: "red" },
	})
		.toFormat(extension)
		.toBuffer();

	return `data:image/${extension};base64,${image.toString("base64")}`;
}
