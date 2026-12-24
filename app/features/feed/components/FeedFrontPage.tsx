import { createMemo } from "solid-js";
import { SendouSwitch } from "~/components/elements/Switch";
import { Main } from "~/components/Main";
import {
	useLocationSearchParams,
	useSearchParam,
} from "~/modules/search-params/hooks";
import * as queries from "../api/feed-queries";
import { feedSearchParams } from "../feed-search-params";
import { Feed } from "./Feed";

/** The front page of feed testers who picked the new home page. */
export function FeedFrontPage() {
	const [test, setTest] = useSearchParam(feedSearchParams, "test");
	const searchParams = useLocationSearchParams(feedSearchParams);
	const data = createMemo(() =>
		queries.feedPage({
			viewAs: searchParams().viewAs,
			test: searchParams().test,
		}),
	);

	return (
		<Main bigger>
			<Feed
				data={data()}
				canViewAs
				headerEnd={
					<SendouSwitch
						isSelected={test()}
						onChange={(isSelected) =>
							setTest(isSelected, { preventScrollReset: true })
						}
						size="small"
					>
						Test items
					</SendouSwitch>
				}
				footer={
					test() ? (
						<p class="text-xs text-lighter">
							Test items: every item type with matching rows in the database,
							seen as {data().viewer.username} with {data().friendCount}{" "}
							friends, falling back to anyone's rows when there are none for
							them. Times are relative to shortly after the latest SendouQ
							match. For production data run the dev server with
							DB_PATH=db-sandbox.sqlite3 and VITE_PROD_MODE=true.
						</p>
					) : null
				}
			/>
		</Main>
	);
}
