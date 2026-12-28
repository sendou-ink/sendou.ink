import { defineFileRoute } from "@solidjs/router/fs";
import { createMemo, For } from "solid-js";
import {
	SendouChipRadio,
	SendouChipRadioGroup,
} from "~/components/elements/ChipRadio";
import {
	SendouSelect,
	SendouSelectItem,
	SendouSelectItemSection,
} from "~/components/elements/Select";
import { ModeImage } from "~/components/Image";
import { LocaleTimeRange } from "~/components/LocaleTimeRange";
import { Main } from "~/components/Main";
import { Pagination } from "~/components/Pagination";
import { topSearchPage } from "~/features/top-search/top-search-urls";
import { useMetaTags } from "~/hooks/useMetaTags";
import { useSearchParamPagination } from "~/hooks/useSearchParamPagination";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { rankedModesShort } from "~/modules/in-game-lists/modes";
import {
	useLocationSearchParams,
	useSearchParamsTyped,
} from "~/modules/search-params/hooks";
import { ogPageImage } from "~/utils/meta-tags";
import type { SendouRouteHandle } from "~/utils/route-handle";
import { navIconUrl } from "~/utils/urls";
import * as queries from "../api/top-search-queries";
import { DivisionImage } from "../components/DivisionImage";
import { LeaderboardPlacementsTable } from "../components/Placements";
import { topSearchSearchParams } from "../top-search-search-params";
import { type MonthYear, monthYearToSpan } from "../top-search-utils";

export const route = defineFileRoute("/xsearch", {
	preload: ({ location }) => {
		void queries.topSearchMonthYears();
		void queries.topSearchPlacements(
			topSearchSearchParams.parse(new URLSearchParams(location.search)),
		);
	},
});

const DIVISIONS = ["WEST", "JPN"] as const;

export const handle: SendouRouteHandle = {
	breadcrumb: () => ({
		imgPath: navIconUrl("xsearch"),
		href: topSearchPage(),
		type: "IMAGE",
	}),
};

export default function XSearchPage() {
	const searchParams = useLocationSearchParams(topSearchSearchParams);
	const data = createMemo(() => queries.topSearchPlacements(searchParams()));

	useMetaTags(() => ({
		title: "X Battle Top 500 Placements",
		ogTitle: "Splatoon 3 X Battle Top 500 results browser",
		description:
			"Splatoon 3 X Battle results for the top 500 players for all the finished seasons in both Tentatek and Takoroka divisions.",
		image: ogPageImage("xsearch"),
	}));

	const pagination = useSearchParamPagination({
		definition: topSearchSearchParams,
		currentPage: () => data().currentPage,
		pagesCount: () => data().pagesCount,
	});

	return (
		<Main halfWidth class="stack lg">
			<div class="stack md">
				<SeasonMonthsSelect />
				<ModeFilter />
				<DivisionFilter />
			</div>
			<LeaderboardPlacementsTable placements={data().placements} />
			{data().pagesCount > 1 ? (
				<Pagination
					currentPage={pagination.currentPage()}
					pagesCount={pagination.pagesCount()}
					nextPage={pagination.nextPage}
					previousPage={pagination.previousPage}
					setPage={pagination.setPage}
				/>
			) : null}
		</Main>
	);
}

function SeasonMonthsSelect() {
	const { t } = useTranslation(["common"]);
	const monthYears = createMemo(() => queries.topSearchMonthYears());
	const [params, setParams] = useSearchParamsTyped(topSearchSearchParams);

	const selected = () => ({
		month: params().month ?? monthYears()[0].month,
		year: params().year ?? monthYears()[0].year,
	});

	return (
		<SendouSelect
			label={t("common:leaderboard.season")}
			selectedKey={monthYearToKey(selected())}
			onSelectionChange={(key) => setParams(keyToMonthYear(String(key)))}
			items={monthYearsGroupedByYear(monthYears())}
			data-testid="xsearch-select"
		>
			{(group: MonthYearsOfYear) => (
				<SendouSelectItemSection heading={group.year}>
					<For each={group.monthYears} keyed={monthYearToKey}>
						{(monthYear) => (
							<SendouSelectItem
								id={monthYearToKey(monthYear())}
								textValue={monthYearSpanTextValue(monthYear())}
							>
								<MonthYearSpan monthYear={monthYear()} />
							</SendouSelectItem>
						)}
					</For>
				</SendouSelectItemSection>
			)}
		</SendouSelect>
	);
}

function MonthYearSpan(props: { monthYear: MonthYear }) {
	const span = () => monthYearToSpan(props.monthYear);

	return (
		<LocaleTimeRange
			from={span().from}
			to={span().to}
			options={{ month: "numeric", year: "numeric" }}
			inline
			wallClock
			data-testid={`xsearch-select-option-${monthYearToKey(props.monthYear)}`}
		/>
	);
}

function ModeFilter() {
	const { t } = useTranslation(["game-misc"]);
	const [params, setParams] = useSearchParamsTyped(topSearchSearchParams);

	return (
		<SendouChipRadioGroup wrap>
			{rankedModesShort.map((mode) => (
				<SendouChipRadio
					name="mode"
					value={mode}
					checked={params().mode === mode}
					onChange={() => setParams({ mode })}
				>
					<span class="stack horizontal xs items-center">
						<ModeImage mode={mode} size={18} />
						{t(`game-misc:MODE_LONG_${mode}`)}
					</span>
				</SendouChipRadio>
			))}
		</SendouChipRadioGroup>
	);
}

function DivisionFilter() {
	const { t } = useTranslation(["common"]);
	const [params, setParams] = useSearchParamsTyped(topSearchSearchParams);

	return (
		<SendouChipRadioGroup>
			{DIVISIONS.map((region) => (
				<SendouChipRadio
					name="region"
					value={region}
					checked={params().region === region}
					onChange={() => setParams({ region })}
				>
					<span class="stack horizontal xs items-center">
						<DivisionImage
							region={region}
							size={18}
							alt=""
							inverted={params().region === region}
						/>
						{t(`common:divisions.${region}`)}
					</span>
				</SendouChipRadio>
			))}
		</SendouChipRadioGroup>
	);
}

type MonthYearsOfYear = ReturnType<typeof monthYearsGroupedByYear>[number];

function monthYearToKey({ month, year }: MonthYear) {
	return `${month}-${year}`;
}

function keyToMonthYear(key: string): MonthYear {
	const [month, year] = key.split("-").map(Number);

	return { month, year };
}

/** Locale independent fallback used for type to select, the visible text is localized separately. */
function monthYearSpanTextValue(monthYear: MonthYear) {
	const span = monthYearToSpan(monthYear);

	return `${monthYearOfDate(span.from)} - ${monthYearOfDate(span.to)}`;
}

function monthYearOfDate(date: Date) {
	return `${date.getMonth() + 1}/${date.getFullYear()}`;
}

function monthYearsGroupedByYear(monthYears: Array<MonthYear>) {
	const grouped = Object.groupBy(monthYears, (monthYear) => monthYear.year);

	return Object.entries(grouped)
		.sort(([yearA], [yearB]) => Number(yearB) - Number(yearA))
		.map(([year, monthYearsOfYear]) => ({
			year,
			key: year,
			monthYears: (monthYearsOfYear ?? []).sort((a, b) => b.month - a.month),
		}));
}
