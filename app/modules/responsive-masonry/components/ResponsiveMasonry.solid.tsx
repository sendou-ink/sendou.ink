// twin-of: ResponsiveMasonry.tsx@dde4ccf3384d
// adapted from https://github.com/cedricdelpoux/react-responsive-masonry

import type { JSX } from "@solidjs/web";
import { useMediaQuery } from "~/hooks/useMediaQuery";
import { Masonry } from "./Masonry";

const THREE_COLUMNS_QUERY = "(width >= 900px)";
const TWO_COLUMNS_QUERY = "(width >= 750px)";

export function ResponsiveMasonry(props: { children: JSX.Element }) {
	const columnsCount = useColumnsCount();

	return (
		<div>
			<Masonry gutter="1rem" columnsCount={columnsCount()}>
				{props.children}
			</Masonry>
		</div>
	);
}

function useColumnsCount() {
	const threeColumns = useMediaQuery(THREE_COLUMNS_QUERY);
	const twoColumns = useMediaQuery(TWO_COLUMNS_QUERY);

	return () => {
		if (threeColumns()) return 3;
		if (twoColumns()) return 2;
		return 1;
	};
}
