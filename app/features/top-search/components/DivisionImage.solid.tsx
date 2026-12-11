// twin-of: DivisionImage.tsx@c2f5a04b9cb9
import { Image } from "~/components/Image";
import { brandImageUrl } from "~/utils/urls";
import type { XRankPlacementRegion } from "../top-search-types";
import styles from "./DivisionImage.module.css";

const TENTATEK_BRAND_ID = "B10";
const TAKOROKA_BRAND_ID = "B11";

/** X Rank division logo. Takoroka has a lighter variant for dark theme, `inverted` flips it for backgrounds contrasting the theme (e.g. a selected chip). */
export function DivisionImage(props: {
	region: XRankPlacementRegion;
	size: number;
	alt: string;
	inverted?: boolean;
}) {
	return (
		<>
			{props.region === "WEST" ? (
				<Image
					path={brandImageUrl(TENTATEK_BRAND_ID)}
					size={props.size}
					alt={props.alt}
				/>
			) : (
				<>
					<Image
						path={brandImageUrl(TAKOROKA_BRAND_ID)}
						size={props.size}
						alt={props.alt}
						containerClassName={
							props.inverted ? styles.darkThemeOnly : styles.lightThemeOnly
						}
					/>
					<Image
						path={`${brandImageUrl(TAKOROKA_BRAND_ID)}-dark`}
						size={props.size}
						alt={props.alt}
						containerClassName={
							props.inverted ? styles.lightThemeOnly : styles.darkThemeOnly
						}
					/>
				</>
			)}
		</>
	);
}
