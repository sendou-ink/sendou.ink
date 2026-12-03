import type {
	AbilityPoints,
	SpecialWeaponParams,
	SubWeaponParams,
} from "~/features/build-analyzer/analyzer-types";
import {
	specialDeviceHp,
	specialFieldHp,
	subStats,
} from "~/features/build-analyzer/core/stats";
import {
	hpDivided,
	mainWeaponParams,
	weaponParams,
} from "~/features/build-analyzer/core/utils";
import type { SubWeaponId } from "~/modules/in-game-lists/types";
import {
	BIG_BUBBLER_ID,
	BOOYAH_BOMB_ID,
	CRAB_TANK_ID,
	SPLASH_WALL_ID,
	SPRINKLER_ID,
	SQUID_BEAKON_ID,
	TORPEDO_ID,
	WAVE_BREAKER_ID,
} from "~/modules/in-game-lists/weapon-ids";
import { invariant } from "~/utils/invariant";
import type { HitPoints } from "../calculator-types";

// not in the param dumps, from the game's own files (12.0.0)
const RAINMAKER_HP = 1000;
const INK_VAC_HP = 1100;
const SUPER_CHUMP_HP = 90;
const TRIPLE_SPLASHDOWN_HP = 60;
const SPLAT_BRELLA_ID = 6000;

export const objectHitPoints = (abilityPoints: AbilityPoints): HitPoints => {
	const params = weaponParams();

	const Wsb_Shield = subStats({
		abilityPoints,
		subWeaponParams: params.subWeapons[SPLASH_WALL_ID] as SubWeaponParams,
	}).subHp?.value;
	const GreatBarrier_Barrier = specialFieldHp({
		abilityPoints,
		specialWeaponParams: params.specialWeapons[
			BIG_BUBBLER_ID
		] as SpecialWeaponParams,
	})?.value;
	const GreatBarrier_WeakPoint = specialDeviceHp({
		abilityPoints,
		specialWeaponParams: params.specialWeapons[
			BIG_BUBBLER_ID
		] as SpecialWeaponParams,
	})?.value;

	invariant(Wsb_Shield);
	invariant(GreatBarrier_Barrier);
	invariant(GreatBarrier_WeakPoint);

	const splatBrellaShieldHp = hpDivided(
		mainWeaponParams(SPLAT_BRELLA_ID).CanopyHP!,
	);

	return {
		BulletUmbrellaCanopyNormal: splatBrellaShieldHp,
		BulletUmbrellaCanopyWide: hpDivided(mainWeaponParams(6010).CanopyHP!),
		BulletUmbrellaCanopyCompact: hpDivided(mainWeaponParams(6020).CanopyHP!),
		BulletShelterCanopyFocus: hpDivided(mainWeaponParams(6030).CanopyHP!),
		BulletUmbrellaCanopyNormal_Launched: splatBrellaShieldHp * 2,
		BulletUmbrellaCanopyWide_Launched: hpDivided(
			mainWeaponParams(6010).CanopyHP! * (10 / 6),
		),
		BulletShelterCanopyFocus_Launched: hpDivided(
			mainWeaponParams(6030).CanopyHP! * (10 / 6),
		),
		Wsb_Shield,
		Bomb_TorpedoBullet: subObjectHp(TORPEDO_ID),
		Chariot: hpDivided(params.specialWeapons[CRAB_TANK_ID].ArmorHP),
		Gachihoko_Barrier: RAINMAKER_HP,
		GreatBarrier_Barrier,
		GreatBarrier_WeakPoint,
		NiceBall_Armor: hpDivided(params.specialWeapons[BOOYAH_BOMB_ID].ArmorHP),
		BlowerInhale: INK_VAC_HP,
		ShockSonar: hpDivided(params.specialWeapons[WAVE_BREAKER_ID].GeneratorHP),
		Wsb_Flag: subObjectHp(SQUID_BEAKON_ID),
		Wsb_Sprinkler: subObjectHp(SPRINKLER_ID),
		Decoy: SUPER_CHUMP_HP,
		BulletPogo: TRIPLE_SPLASHDOWN_HP,
	};
};

function subObjectHp(subWeaponId: SubWeaponId) {
	const hp = weaponParams().subWeapons[subWeaponId].ObjectHP;
	invariant(hp, `Sub weapon ${subWeaponId} has no HP`);

	return hpDivided(hp);
}
