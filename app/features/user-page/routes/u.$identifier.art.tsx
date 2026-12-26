import type { RouteProps } from "@solidjs/router";
import { defineFileRoute } from "@solidjs/router/fs";
import { createMemo, For } from "solid-js";
import { EmptyState } from "~/components/EmptyState";
import { ArtGrid } from "~/features/art/components/ArtGrid";
import * as ArtListing from "~/features/art/core/ArtListing";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { useSearchParam } from "~/modules/search-params/hooks";
import type { SendouRouteHandle } from "~/utils/route-handle";
import * as queries from "../api/user-page-queries";
import { SubPageHeader } from "../components/SubPageHeader";
import { useUserPageLayoutData } from "../user-page-hooks";
import { userArtSearchParams } from "../user-page-search-params";

export const route = defineFileRoute("/u/:identifier/art", {
	preload: ({ params }) => {
		void queries.userArt(params.identifier);
	},
});

export const handle: SendouRouteHandle = {
	i18n: ["art"],
};

const ALL_TAGS_KEY = "ALL";
export default function UserArtPage(props: RouteProps<"/u/:identifier/art">) {
	const { t } = useTranslation(["art", "common"]);
	const data = createMemo(() => queries.userArt(props.params.identifier));
	const [type, setType] = useSearchParam(userArtSearchParams, "source");
	const [tagParam, setFilteredTag] = useSearchParam(userArtSearchParams, "tag");
	const filteredTag = () =>
		data().tagCounts?.find((tagCount) => tagCount[0] === tagParam())?.[0] ??
		null;
	const layoutData = useUserPageLayoutData();

	const hasBothArtMadeByAndMadeOf = () =>
		ArtListing.hasBothSources(data().arts);
	const arts = () =>
		ArtListing.filterUserArts(data().arts, {
			source: type(),
			tag: filteredTag(),
		});

	return (
		<div class="stack md">
			<SubPageHeader user={layoutData().user} title={t("common:pages.art")} />
			<div class="stack horizontal justify-between items-start text-xs text-lighter">
				<div>
					{data().unvalidatedArtCount > 0
						? t("art:pendingApproval", { count: data().unvalidatedArtCount })
						: null}
				</div>
			</div>

			{hasBothArtMadeByAndMadeOf() || data().tagCounts ? (
				<div class="stack md horizontal items-center flex-wrap">
					{data().tagCounts ? (
						<select
							onChange={(e) =>
								setFilteredTag(
									e.currentTarget.value === ALL_TAGS_KEY
										? null
										: e.currentTarget.value,
								)
							}
							class="w-max"
						>
							<option
								value={ALL_TAGS_KEY}
								selected={(filteredTag() ?? ALL_TAGS_KEY) === ALL_TAGS_KEY}
							>
								{t("art:radios.all")} ({data().arts.length})
							</option>
							<For each={data().tagCounts} keyed={([tag]) => tag}>
								{(tagCount) => (
									<option
										value={tagCount()[0]}
										selected={filteredTag() === tagCount()[0]}
									>
										#{tagCount()[0]} ({tagCount()[1]})
									</option>
								)}
							</For>
						</select>
					) : null}
					{hasBothArtMadeByAndMadeOf() ? (
						<div class="stack md horizontal">
							<div class="stack xs horizontal items-center">
								<input
									type="radio"
									id="all"
									checked={type() === "ALL"}
									onChange={() => setType("ALL")}
								/>
								<label for="all" class="mb-0">
									{t("art:radios.all")}
								</label>
							</div>
							<div class="stack xs horizontal items-center">
								<input
									type="radio"
									id="made-by"
									checked={type() === "MADE-BY"}
									onChange={() => setType("MADE-BY")}
								/>
								<label for="made-by" class="mb-0">
									{t("art:radios.madeBy")}
								</label>
							</div>
							<div class="stack xs horizontal items-center">
								<input
									type="radio"
									id="made-of"
									checked={type() === "MADE-OF"}
									onChange={() => setType("MADE-OF")}
								/>
								<label for="made-of" class="mb-0">
									{t("art:radios.madeFor")}
								</label>
							</div>
						</div>
					) : null}
				</div>
			) : null}

			{layoutData().user.commissionsOpen || layoutData().user.commissionText ? (
				<div class="whitespace-pre-wrap">
					{layoutData().user.commissionsOpen ? (
						<span class="art__comms-header">
							{t("art:commissionsOpen")} {">>>"}
						</span>
					) : (
						<span class="art__comms-header text-lighter">
							{t("art:commissionsClosed")} {">>>"}
						</span>
					)}{" "}
					{layoutData().user.commissionText}
				</div>
			) : null}

			{arts().length > 0 ? (
				<ArtGrid arts={arts()} enablePreview />
			) : (
				<EmptyState navItem="art">
					{data().arts.length > 0
						? t("common:noResults")
						: t("art:userArt.empty")}
				</EmptyState>
			)}
		</div>
	);
}
