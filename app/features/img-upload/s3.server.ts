import {
	NoSuchKey,
	NotFound,
	S3,
	S3ServiceException,
} from "@aws-sdk/client-s3";
import { ServerConfig } from "~/config.server";

const IMMUTABLE_CACHE_CONTROL = "public, max-age=31536000, immutable";

/** Uploads a publicly readable object that never changes under its key, so it is cached forever. */
export async function uploadImmutableToS3({
	key,
	body,
	contentType,
}: {
	key: string;
	body: Uint8Array;
	contentType: string;
}) {
	await s3Client().putObject({
		Bucket: ServerConfig.storage.bucket,
		Key: key,
		Body: body,
		ACL: "public-read",
		ContentType: contentType,
		CacheControl: IMMUTABLE_CACHE_CONTROL,
	});
}

/** The object's bytes, `null` when there is no object under `key`. */
export async function downloadFromS3(key: string) {
	try {
		const object = await s3Client().getObject({
			Bucket: ServerConfig.storage.bucket,
			Key: key,
		});
		return object.Body ? await object.Body.transformToByteArray() : null;
	} catch (error) {
		if (
			error instanceof NoSuchKey ||
			(error instanceof S3ServiceException &&
				error.$metadata.httpStatusCode === 404)
		) {
			return null;
		}
		throw error;
	}
}

export async function existsInS3(key: string) {
	try {
		await s3Client().headObject({
			Bucket: ServerConfig.storage.bucket,
			Key: key,
		});
		return true;
	} catch (error) {
		if (
			error instanceof NotFound ||
			(error instanceof S3ServiceException &&
				error.$metadata.httpStatusCode === 404)
		) {
			return false;
		}
		throw error;
	}
}

export async function deleteFromS3(keys: string[]) {
	if (keys.length === 0) return;

	await s3Client().deleteObjects({
		Bucket: ServerConfig.storage.bucket,
		Delete: { Objects: keys.map((Key) => ({ Key })) },
	});
}

let client: S3 | null = null;
function s3Client() {
	if (client) return client;

	const { endpoint, accessKey, secret, region } = ServerConfig.storage;

	client = new S3({
		endpoint,
		forcePathStyle: false,
		credentials: {
			accessKeyId: accessKey,
			secretAccessKey: secret,
		},
		region,
	});

	return client;
}
