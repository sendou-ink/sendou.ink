export type ImageExtension = "webp" | "png" | "jpeg" | "gif";

const BASE64_DATA_URL_PREFIX_REGEX = /^data:[^,]*;base64,/;
/** Decodes to 18 bytes, enough for every magic byte check. */
const LEADING_BASE64_LENGTH = 24;

/** Resolves the image format from the file's leading magic bytes; `null` if it is none of the supported formats. */
export function imageExtensionFromMagicBytes(
	bytes: Uint8Array,
): ImageExtension | null {
	const ascii = (start: number, end: number) =>
		String.fromCharCode(...bytes.subarray(start, end));

	if (bytes.length > 12 && ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") {
		return "webp";
	}

	if (bytes.length > 8 && bytes[0] === 0x89 && ascii(1, 4) === "PNG") {
		return "png";
	}

	if (
		bytes.length > 3 &&
		bytes[0] === 0xff &&
		bytes[1] === 0xd8 &&
		bytes[2] === 0xff
	) {
		return "jpeg";
	}

	if (bytes.length > 6 && ["GIF87a", "GIF89a"].includes(ascii(0, 6))) {
		return "gif";
	}

	return null;
}

/** Resolves the image format of a base64 data URL from its leading bytes; its declared mime type is ignored, as browsers take that from the file name. */
export function imageExtensionFromDataUrl(dataUrl: string) {
	const prefix = BASE64_DATA_URL_PREFIX_REGEX.exec(dataUrl)?.[0];
	if (!prefix) return null;

	const leadingBase64 = dataUrl.slice(
		prefix.length,
		prefix.length + LEADING_BASE64_LENGTH,
	);
	try {
		return imageExtensionFromMagicBytes(
			Uint8Array.from(atob(leadingBase64), (char) => char.charCodeAt(0)),
		);
	} catch {
		return null;
	}
}

/** Max length of a base64 data URL for `bytes` decoded bytes, prefix included. */
export function maxDataUrlLength(bytes: number) {
	return Math.ceil(bytes / 3) * 4 + 32;
}
