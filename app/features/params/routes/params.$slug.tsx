import type { RouteProps } from "@solidjs/router";
import { defineFileRoute } from "@solidjs/router/fs";
import { createMemo } from "solid-js";
import { useMetaTags } from "~/hooks/useMetaTags";
import type {
	MainWeaponId,
	SpecialWeaponId,
	SubWeaponId,
} from "~/modules/in-game-lists/types";
import type { SendouRouteHandle } from "~/utils/remix.server";
import {
	outlinedMainWeaponImageUrl,
	specialWeaponImageUrl,
	subWeaponImageUrl,
	weaponParamsPage,
} from "~/utils/urls";
import * as queries from "../api/params-queries";
import { WeaponParamsView } from "../components/WeaponParamsView";
import type { WeaponParamKind } from "../weapon-params-types";

export const route = defineFileRoute("/params/:slug", {
	preload: ({ params }) => void queries.weaponParams(params.slug),
});

export const handle: SendouRouteHandle = {
	i18n: ["weapons", "common", "analyzer", "params"],
	breadcrumb: async ({ match }) => {
		// the page shows the query's error (a missing weapon), the breadcrumbs just leave it out
		const data = await queries
			.weaponParams(match.params.slug as string)
			.catch(() => null);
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

export default function WeaponParamsPage(props: RouteProps<"/params/:slug">) {
	const data = createMemo(() => queries.weaponParams(props.params.slug));

	useMetaTags(() => ({
		title: `${data().weaponName} parameters`,
		description: `${data().weaponName} parameters with version history compared across ${comparedAcross(data().kind)}.`,
	}));

	return (
		<WeaponParamsView
			kind={data().kind}
			weaponId={data().weaponId}
			categoryWeaponIds={data().categoryWeaponIds}
			weaponParams={data().weaponParams}
			specialPoints={data().specialPoints}
			damageMultipliers={data().damageMultipliers}
			versions={data().versions}
			patchHistory={data().patchHistory}
			kitPatchHistories={data().kitPatchHistories}
			kits={data().kits}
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
