import sharp from "sharp";
import { requireUser } from "~/features/auth/core/user.server";
import { downloadFromS3 } from "~/features/img-upload/s3.server";
import * as AvatarAccessoryRepository from "../AvatarAccessoryRepository.server";

export const loader = async () => {
	requireUser();

	const { wearing } = await AvatarAccessoryRepository.findOwn();
	if (!wearing?.isShown) {
		return new Response(null, { status: 404 });
	}

	const image = await downloadFromS3(wearing.fileName);
	if (!image) {
		return new Response(null, { status: 404 });
	}

	// PNG is what other sites take as a profile picture
	const png = await sharp(image).png().toBuffer();

	return new Response(new Uint8Array(png), {
		status: 200,
		headers: {
			"Content-Type": "image/png",
			"Content-Disposition": 'attachment; filename="sendou-ink-avatar.png"',
			"Cache-Control": "private, no-store",
		},
	});
};
