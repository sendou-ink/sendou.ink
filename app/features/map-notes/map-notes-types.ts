import type { MainWeaponId } from "~/modules/in-game-lists/types";

/** Main weapons of a plan's players by team, team A first, each in slot order. */
export type MapNoteWeapons = [teamA: MainWeaponId[], teamB: MainWeaponId[]];

export type MapNoteVisibilityType = "PRIVATE" | "TEAM" | "PUBLIC";
