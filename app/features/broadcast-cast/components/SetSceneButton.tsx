import type { JSX } from "@solidjs/web";
import { SendouButton } from "~/components/elements/Button";
import { useTranslation } from "~/modules/i18n/useTranslation";
import * as mutations from "../api/broadcast-cast-mutations";
import { useCastMutation } from "../broadcast-cast-hooks";
import type { CastScene } from "../broadcast-cast-types";

/** A tile of the dashboard's scene picker, giving the staged item its scene and pending until it has it. */
export function SetSceneButton(props: {
	itemId: number;
	scene: CastScene;
	class: string;
	isDisabled: boolean;
	children: JSX.Element;
}) {
	const { t } = useTranslation(["broadcast"]);
	const setScene = useCastMutation(mutations.setScene);

	return (
		<SendouButton
			class={props.class}
			isDisabled={props.isDisabled}
			title={props.isDisabled ? t("broadcast:dashboard.needsMatch") : undefined}
			testId={`broadcast-scene-${props.scene}`}
			isPending={setScene.pending()}
			onClick={() =>
				void setScene({ itemId: props.itemId, scene: props.scene })
			}
		>
			{props.children}
		</SendouButton>
	);
}
