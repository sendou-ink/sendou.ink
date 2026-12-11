// twin-of: TopTenPlayer.tsx@7187a803382b
import type { JSX } from "@solidjs/web";
import { createMemo } from "solid-js";
import { Flag } from "~/components/Flag";
import { Image } from "~/components/Image";
import { Placement } from "~/components/Placement";
import { invariant } from "~/utils/invariant";
import { winnersImageUrl } from "~/utils/urls";
import playerData from "../top-ten.json";
import styles from "./TopTenPlayer.module.css";

export function TopTenPlayer(props: {
	power?: number;
	placement: number;
	season: number;
	small?: boolean;
}) {
	const small = () => props.small ?? false;
	const data = createMemo(() => {
		const result = playerData[props.season]?.[props.placement - 1];
		invariant(
			result,
			`No data for season ${props.season} and placement ${props.placement}`,
		);
		return result;
	});

	const transformMultiplier = () => (small() ? 1 / 3 : 1);

	const containerStyle = (): JSX.CSSProperties => {
		const transforms = data().transforms;

		return {
			"--winner-top": transforms?.top
				? `${transforms.top * transformMultiplier()}px`
				: undefined,
			"--winner-left": transforms?.left
				? `${transforms.left * transformMultiplier()}px`
				: undefined,
		};
	};

	return (
		<div
			class={[
				"stack horizontal items-center text-main-forced",
				{
					md: !small(),
					sm: small(),
					"mt-2": small(),
				},
			]}
		>
			<div class={[styles.container, { [styles.containerSmall]: small() }]}>
				<Image
					path={winnersImageUrl({
						season: props.season,
						placement: props.placement,
					})}
					alt=""
					containerClassName={styles.imgContainer}
					class={styles.img}
					height={small() ? 50 : 150}
					containerStyle={containerStyle()}
				/>
			</div>
			<div>
				<div
					class="text-xs text-lighter stack horizontal xxs items-center"
					style={
						props.placement > 3 ? { "margin-block-end": "-4px" } : undefined
					}
				>
					{props.placement <= 3 ? (
						<Placement
							placement={props.placement}
							size={15}
							iconClassName="mr-1"
						/>
					) : null}{" "}
					<Placement
						placement={props.placement}
						textOnly
						showAsSuperscript={false}
					/>{" "}
					place
				</div>
				{!small() ? (
					<>
						<div class="text-xl font-semi-bold">
							<Flag tiny countryCode={data().countryCode} /> {data().name}
						</div>
						<div class="text-lg font-bold" style={{ "line-height": "1" }}>
							{props.power}
						</div>
					</>
				) : null}
			</div>
		</div>
	);
}
