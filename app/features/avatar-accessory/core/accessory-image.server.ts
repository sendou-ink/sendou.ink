import sharp from "sharp";
import { smallImageCopy } from "~/features/img-upload/image-bytes.server";
import {
	deleteFromS3,
	downloadFromS3,
	uploadImmutableToS3,
} from "~/features/img-upload/s3.server";
import { fetchWithTimeout } from "~/utils/fetch";
import { shortNanoid } from "~/utils/id";
import { invariant } from "~/utils/invariant";
import { avatarAccessoryImageUrl, smallImageFileName } from "~/utils/urls";
import * as AvatarAccessory from "./AvatarAccessory";

const MIN_SIZE_PX = 240;
const MAX_SIZE_PX = 512;

const pngDataUrls = new Map<
	AvatarAccessory.AvatarAccessoryId,
	Promise<string>
>();

/**
 * Draws the accessory on the avatar stored as `avatarFileName` and stores the result (plus its
 * small copy) as an immutable webp. Returns the new file name.
 */
export async function storeAvatarWithAccessory({
	userId,
	avatarFileName,
	accessory,
	placement,
}: {
	userId: number;
	avatarFileName: string;
	accessory: AvatarAccessory.AvatarAccessoryId;
	placement: AvatarAccessory.Placement;
}) {
	const avatar = await downloadFromS3(avatarFileName);
	invariant(avatar, `Avatar ${avatarFileName} missing from storage`);

	const composited = await composite({ avatar, accessory, placement });

	const fileName = `avatar-accessory-${userId}-${shortNanoid()}.webp`;
	await uploadImmutableToS3({
		key: fileName,
		body: composited,
		contentType: "image/webp",
	});
	await uploadImmutableToS3({
		key: smallImageFileName(fileName),
		body: await smallImageCopy(composited, "webp"),
		contentType: "image/webp",
	});

	return fileName;
}

/** Deletes stored avatars with an accessory, with their small copies. */
export function deleteAvatarsWithAccessory(fileNames: string[]) {
	return deleteFromS3(
		fileNames.flatMap((fileName) => [fileName, smallImageFileName(fileName)]),
	);
}

async function composite({
	avatar,
	accessory,
	placement,
}: {
	avatar: Uint8Array;
	accessory: AvatarAccessory.AvatarAccessoryId;
	placement: AvatarAccessory.Placement;
}) {
	const { width = MIN_SIZE_PX, height = MIN_SIZE_PX } =
		await sharp(avatar).metadata();
	const sizePx = Math.min(
		MAX_SIZE_PX,
		Math.max(MIN_SIZE_PX, Math.min(width, height)),
	);

	const square = await sharp(avatar)
		.resize(sizePx, sizePx, { fit: "cover" })
		.toBuffer();
	const layer = Buffer.from(
		AvatarAccessory.layerSvg({
			id: accessory,
			placement,
			sizePx,
			imageHref: await pngDataUrl(accessory),
		}),
	);

	return sharp(square)
		.composite([{ input: layer }])
		.webp({ quality: 90 })
		.toBuffer();
}

/**
 * The accessory's picture (from the static assets CDN) as a PNG data URL, the only raster format
 * sharp's SVG renderer draws. Fetched once per accessory.
 */
function pngDataUrl(accessory: AvatarAccessory.AvatarAccessoryId) {
	let dataUrl = pngDataUrls.get(accessory);
	if (!dataUrl) {
		dataUrl = fetchAsPngDataUrl(avatarAccessoryImageUrl(accessory));
		dataUrl.catch(() => pngDataUrls.delete(accessory));
		pngDataUrls.set(accessory, dataUrl);
	}

	return dataUrl;
}

async function fetchAsPngDataUrl(url: string) {
	const response = await fetchWithTimeout(url);
	if (!response.ok) {
		throw new Error(`Fetching ${url} failed with ${response.status}`);
	}

	const png = await sharp(Buffer.from(await response.arrayBuffer()))
		.png()
		.toBuffer();

	return `data:image/png;base64,${png.toString("base64")}`;
}
