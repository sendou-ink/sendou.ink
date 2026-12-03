import { describe, expect, test } from "vitest";
import { objectHitPoints } from "./objectHitPoints";

describe("objectHitPoints", () => {
	test.each([
		["Wsb_Sprinkler", 120],
		["Wsb_Flag", 120],
		["Bomb_TorpedoBullet", 20],
		["NiceBall_Armor", 470],
		["ShockSonar", 480],
		["BulletUmbrellaCanopyNormal", 500],
		["BulletUmbrellaCanopyNormal_Launched", 1000],
		["GreatBarrier_Barrier", 2400],
		["GreatBarrier_WeakPoint", 1536],
		["BlowerInhale", 1100],
		["Decoy", 90],
		["BulletPogo", 60],
	] as const)("%s has %i HP without abilities", (receiver, hp) => {
		expect(objectHitPoints(new Map())[receiver]).toBe(hp);
	});
});
