// twin-of: BuildStatsDateFilter.tsx@b848a1ef4799
import { createMemo, For } from "solid-js";
import { FilterBar } from "~/components/filter-bar/FilterBar";
import { Calendar } from "~/components/icons/lucide";
import { RECENT_PATCHES } from "~/features/builds/builds-constants";
import { BuildDateFilter } from "~/features/builds/components/BuildFilters";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { useSearchParamsTyped } from "~/modules/search-params/hooks";
import { ANY_TIME } from "../build-stats-constants";
import { buildStatsSearchParams } from "../build-stats-search-params";
import styles from "./BuildStatsDateFilter.module.css";

/** Filter of the build stats pages picking the patch the builds have to be updated since. `loaderDate` is the date the loader resolved to when none is selected. */
export function BuildStatsDateFilter(props: { loaderDate: string }) {
	const { t } = useTranslation(["builds"]);
	const [params, setParams] = useSearchParamsTyped(buildStatsSearchParams);
	const date = () => params().date ?? props.loaderDate;

	const options = createMemo(() => [
		{ date: ANY_TIME, label: t("builds:filters.date.anyTime") },
		...RECENT_PATCHES.map((patch) => ({
			date: patch.date,
			label: t("builds:filters.date.patch", { patch: patch.patch }),
		})),
	]);
	// every label takes up space so the pill keeps its width when the value changes; created once as
	// the filter bar reads the value more than once
	const formattedValue = (
		<span class={styles.value}>
			<For each={options()} keyed={(option) => option.date}>
				{(option) => (
					<span aria-hidden={option().date !== date() ? "true" : "false"}>
						{option().label}
					</span>
				)}
			</For>
		</span>
	);

	return (
		<FilterBar
			pills={[
				{
					key: "date",
					get name() {
						return t("builds:filters.updatedSince");
					},
					get icon() {
						return <Calendar />;
					},
					formattedValue,
					usableLoggedOut: true,
					testId: "date-filter",
					get popover() {
						return (
							<BuildDateFilter
								date={date() === ANY_TIME ? null : date()}
								onChange={(newDate) => setParams({ date: newDate ?? ANY_TIME })}
							/>
						);
					},
				},
			]}
		/>
	);
}
