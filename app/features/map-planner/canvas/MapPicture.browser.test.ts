import { describe, expect, test } from "vitest";
import * as PlanMap from "../core/PlanMap";
import * as MapPicture from "./MapPicture";

const NO_OVERLAYS: MapPicture.MapPictureOverlays = {
	isInked: false,
	rainmakerCount: null,
	areClamSpawnsShown: false,
};

/** The share of the picture's pixels that are neither see-through nor a shade of grey. */
async function colouredShare(picture: Blob) {
	const bitmap = await createImageBitmap(picture);
	const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
	const context = canvas.getContext("2d")!;
	context.drawImage(bitmap, 0, 0);
	const { data } = context.getImageData(0, 0, bitmap.width, bitmap.height);
	let coloured = 0;
	for (let pixel = 0; pixel < data.length; pixel += 4) {
		const channels = data.subarray(pixel, pixel + 3);
		if (
			data[pixel + 3] > 0 &&
			Math.max(...channels) - Math.min(...channels) > 40
		) {
			coloured++;
		}
	}
	return coloured / (bitmap.width * bitmap.height);
}

describe("MapPicture.render", () => {
	test("draws a map at the size of its part of the render and leaves nothing on the page", async () => {
		const picture = await MapPicture.render("2-RM", NO_OVERLAYS);

		const bitmap = await createImageBitmap(picture);
		const bounds = PlanMap.boundsOf("2-RM");
		expect([bitmap.width, bitmap.height]).toEqual([
			bounds.width,
			bounds.height,
		]);
		expect(document.querySelector("canvas")).toBeNull();
	});

	test("shows the overlays asked for", async () => {
		const plain = await colouredShare(
			await MapPicture.render("2-RM", NO_OVERLAYS),
		);
		const inked = await colouredShare(
			await MapPicture.render("2-RM", { ...NO_OVERLAYS, isInked: true }),
		);
		const counted = await colouredShare(
			await MapPicture.render("2-RM", {
				...NO_OVERLAYS,
				rainmakerCount: { team: 0, isCheckpointBroken: false },
			}),
		);
		const countedPastCheckpoint = await colouredShare(
			await MapPicture.render("2-RM", {
				...NO_OVERLAYS,
				rainmakerCount: { team: 0, isCheckpointBroken: true },
			}),
		);

		expect(inked).toBeGreaterThan(plain + 0.1);
		expect(counted).toBeGreaterThan(plain + 0.05);
		// the count runs on to the goal once the checkpoint is broken
		expect(countedPastCheckpoint).toBeGreaterThan(counted + 0.05);
	});

	test("rejects a key that is no map", async () => {
		await expect(
			MapPicture.render("99-XX" as PlanMap.MapKey, NO_OVERLAYS),
		).rejects.toThrow("No map");
	});
});
