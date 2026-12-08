// twin-of: PopularBuildCard.tsx@19194450fd7f
import { For } from "solid-js";
import { Ability } from "~/components/Ability";
import { LinkButton } from "~/components/elements/Button";
import { Image, ModeImage } from "~/components/Image";
import { Search, Users } from "~/components/icons/lucide";
import { analyzerPage } from "~/features/build-analyzer/analyzer-urls";
import { isStackableAbility } from "~/features/build-analyzer/core/ability-points";
import { MAX_BUILD_FILTERS } from "~/features/builds/builds-constants";
import { buildsSearchParams } from "~/features/builds/builds-search-params";
import type { AbilityFilter } from "~/features/builds/builds-types";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type {
	Ability as AbilityType,
	BuildAbilitiesTuple,
	MainWeaponId,
	ModeShort,
} from "~/modules/in-game-lists/types";
import { navIconUrl, weaponBuildPage } from "~/utils/urls";
import styles from "./PopularBuildCard.module.css";

interface PopularBuild {
	rank: number;
	playersCount: number;
	playersPercentage: number;
	abilities: BuildAbilitiesTuple;
	modes: ModeShort[];
	abilityPoints: Array<{ ability: AbilityType; abilityPoints: number }>;
}

/** An ability combination many players run: how many, its most common gear layout and links to try it out or find builds like it. */
export function PopularBuildCard(props: {
	build: PopularBuild;
	/** The bar showing the players count is relative to this. */
	mostPopularPlayersCount: number;
	weaponId: MainWeaponId;
	slug: string;
}) {
	const { t } = useTranslation(["builds", "common"]);
	const playersLabel = () =>
		t("builds:popular.players", {
			count: props.build.playersCount,
		});

	return (
		<li class={styles.card}>
			<div class={styles.header}>
				<span class={styles.rank} data-top={String(props.build.rank <= 3)}>
					#{props.build.rank}
				</span>
				<div class={styles.modes}>
					<For each={props.build.modes}>
						{(mode) => <ModeImage mode={mode} size={20} />}
					</For>
				</div>
			</div>
			<div class="stack xs">
				<div class="stack horizontal sm justify-between text-xs">
					<span class="stack horizontal xs items-center font-semi-bold">
						<Users size={14} class="text-lighter" />
						{playersLabel()}
					</span>
					<span class="text-lighter">{props.build.playersPercentage}%</span>
				</div>
				<progress
					class={styles.playersBar}
					value={props.build.playersCount}
					max={props.mostPopularPlayersCount}
					aria-label={playersLabel()}
				/>
			</div>
			<div class={styles.abilities}>
				<For each={props.build.abilities.flat()} keyed={false}>
					{(ability, i) => (
						<Ability ability={ability()} size={i % 4 === 0 ? "MAIN" : "SUB"} />
					)}
				</For>
			</div>
			<div class={styles.actions}>
				<LinkButton
					to={analyzerPage({
						weaponId: props.weaponId,
						abilities: props.build.abilities.flat(),
					})}
					shape="circle"
					variant="minimal"
					class={styles.action}
					aria-label={t("common:pages.analyzer")}
				>
					<Image
						size={20}
						alt={t("common:pages.analyzer")}
						path={navIconUrl("analyzer")}
					/>
				</LinkButton>
				<LinkButton
					to={buildsSearchParams.href(weaponBuildPage(props.slug), {
						abilities: similarBuildFilters(props.build.abilityPoints),
					})}
					shape="circle"
					variant="minimal"
					class={styles.action}
					icon={<Search />}
					aria-label={t("builds:popular.findSimilar")}
				/>
			</div>
		</li>
	);
}

function similarBuildFilters(
	buildAbilityPoints: PopularBuild["abilityPoints"],
): AbilityFilter[] {
	return buildAbilityPoints
		.slice(0, MAX_BUILD_FILTERS)
		.map(({ ability, abilityPoints }) =>
			isStackableAbility(ability)
				? { type: "AT_LEAST", ability, ap: abilityPoints }
				: { type: "HAS", ability },
		);
}
