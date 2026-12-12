// twin-of: params.$slug.tsx@970764939215

import * as R from "remeda";
import { createMemo } from "solid-js";
import { useLoaderData } from "~/glue/matches";
import type {
	MainWeaponId,
	SpecialWeaponId,
	SubWeaponId,
} from "~/modules/in-game-lists/types";
import type { MetaFunction } from "~/utils/http";
import type { SerializeFrom } from "~/utils/remix";
import { metaTags } from "~/utils/remix";
import type { SendouRouteHandle } from "~/utils/remix.server";
import {
	outlinedMainWeaponImageUrl,
	specialWeaponImageUrl,
	subWeaponImageUrl,
	weaponParamsPage,
} from "~/utils/urls";
import { WeaponParamsView } from "../components/WeaponParamsView";
import type { loader } from "../loaders/params.$slug.server";
import type { WeaponParamKind } from "../weapon-params-types";

export const handle: SendouRouteHandle = {
	i18n: ["weapons", "common", "analyzer", "params"],
	breadcrumb: ({ match }) => {
		const data = match.loaderData as SerializeFrom<typeof loader> | undefined;
		if (!data) return [];
		return [
			{
				imgPath: weaponImageUrl(data.kind, data.weaponId),
				href: weaponParamsPage(data.slug),
				type: "IMAGE",
			},
		];
	},
};

export const meta: MetaFunction<typeof loader> = (args) => {
	if (!args.loaderData) return [];
	return metaTags({
		title: `${args.loaderData.weaponName} parameters`,
		description: `${args.loaderData.weaponName} parameters with version history compared across ${comparedAcross(args.loaderData.kind)}.`,
		location: args.location,
	});
};

export default function WeaponParamsPage() {
	const data = useLoaderData<typeof loader>();
	// the loader runs again on every search param change: keep its unchanged data from re-rendering every table cell
	const view = createMemo(
		() => ({
			kind: data.kind,
			weaponId: data.weaponId,
			categoryWeaponIds: data.categoryWeaponIds,
			weaponParams: data.weaponParams,
			specialPoints: data.specialPoints,
			damageMultipliers: data.damageMultipliers,
			versions: data.versions,
			patchHistory: data.patchHistory,
			kitPatchHistories: data.kitPatchHistories,
			kits: data.kits,
		}),
		{ equals: R.isDeepEqual },
	);

	return (
		<WeaponParamsView
			kind={view().kind}
			weaponId={view().weaponId}
			categoryWeaponIds={view().categoryWeaponIds}
			weaponParams={view().weaponParams}
			specialPoints={view().specialPoints}
			damageMultipliers={view().damageMultipliers}
			versions={view().versions}
			patchHistory={view().patchHistory}
			kitPatchHistories={view().kitPatchHistories}
			kits={view().kits}
		/>
	);
}

function weaponImageUrl(kind: WeaponParamKind, weaponId: number) {
	if (kind === "sub") return subWeaponImageUrl(weaponId as SubWeaponId);
	if (kind === "special") {
		return specialWeaponImageUrl(weaponId as SpecialWeaponId);
	}
	return outlinedMainWeaponImageUrl(weaponId as MainWeaponId);
}

function comparedAcross(kind: WeaponParamKind) {
	if (kind === "sub") return "all sub weapons";
	if (kind === "special") return "all special weapons";
	return "the weapon's category";
}
