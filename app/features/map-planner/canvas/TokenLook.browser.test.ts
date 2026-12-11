import { describe, expect, test } from "vitest";
import * as PlanDocument from "../core/PlanDocument";
import * as TokenLook from "./TokenLook";

const PLAYER = PlanDocument.newPlayer(40);

function updated(
	player: TokenLook.TokenPlayer,
	slap?: { previous: TokenLook.TokenPlayer; progress: number },
) {
	const parts = TokenLook.createParts();
	TokenLook.update(parts, {
		player,
		isEnemy: false,
		isSelected: false,
		teamColor: "#3d63f5",
		slap,
	});

	return parts;
}

describe("TokenLook.update", () => {
	test.each([
		{ status: "dead", mark: "cross" },
		{ status: "sharking", mark: "ripple" },
		{ status: "jumping", mark: "jumpBadge" },
	] as const)(
		"slaps the mark of a new status on, from big and see-through to its size: $status",
		({ status, mark }) => {
			const player = { ...PLAYER, status };
			const at = (progress: number) =>
				updated(player, { previous: PLAYER, progress })[mark];

			expect(at(0).scaleX()).toBeGreaterThan(1.5);
			expect(at(0).opacity()).toBe(0);
			expect(at(0.4).scaleX()).toBeGreaterThan(1);
			expect(at(0.4).scaleX()).toBeLessThan(at(0).scaleX());
			expect(at(0.4).opacity()).toBe(1);
			expect(at(0.8).scaleX()).toBeLessThan(1);
			expect(at(1).scaleX()).toBeCloseTo(1);
		},
	);

	test.each([
		{ why: "the special", change: { specialActive: true } },
		{ why: "another weapon", change: { weaponId: 50 } as const },
		{ why: "the Rainmaker", change: { carriesRainmaker: true } },
	])("slaps the image on when the player got $why", ({ change }) => {
		const parts = updated(
			{ ...PLAYER, ...change },
			{ previous: PLAYER, progress: 0.2 },
		);

		expect(parts.image.scaleX()).toBeGreaterThan(1);
	});

	test("leaves alone what the player already had, or lost", () => {
		const dead = { ...PLAYER, status: "dead" as const };

		const stillDead = updated(dead, { previous: dead, progress: 0.2 });
		const alive = updated(PLAYER, {
			previous: { ...dead, specialActive: true },
			progress: 0.2,
		});

		expect(stillDead.cross.scaleX()).toBe(1);
		expect(stillDead.cross.opacity()).toBe(1);
		expect(alive.image.scaleX()).toBe(1);
		expect(alive.image.opacity()).toBe(1);
	});

	test("the Rainmaker carrier's token shows the Rainmaker, their weapon small beside it", () => {
		const carrier = updated({ ...PLAYER, carriesRainmaker: true });
		const player = updated(PLAYER);

		expect(carrier.weaponBadge.isVisible()).toBe(true);
		expect(player.weaponBadge.isVisible()).toBe(false);
	});

	test("a player on the tower has the tower's badge, slapped on when they just got on it", () => {
		const rider = { ...PLAYER, ridesTower: true };

		expect(updated(PLAYER).towerBadge.visible()).toBe(false);
		expect(updated(rider).towerBadge.visible()).toBe(true);
		expect(
			updated(rider, { previous: PLAYER, progress: 0.2 }).towerBadge.scaleX(),
		).toBeGreaterThan(1);
	});

	test("draws everything at its size when nothing is slapped on", () => {
		const parts = updated({ ...PLAYER, status: "jumping" });

		expect(parts.jumpBadge.scaleX()).toBe(1);
		expect(parts.jumpBadge.opacity()).toBe(1);
	});
});
