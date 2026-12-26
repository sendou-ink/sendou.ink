import type { Namespace, TFunction } from "i18next";
import type { navItems } from "~/components/layout/nav-items";
import type { Params } from "./http";

export type Breadcrumb =
	| {
			imgPath: string;
			type: "IMAGE";
			href: string;
			text?: string;
			/** Seed for the identicon shown if `imgPath` fails to load. */
			identiconInput?: string;
	  }
	| { text: string; type: "TEXT"; href: string };

type BreadcrumbResult = Breadcrumb | Array<Breadcrumb> | undefined;

/** Route `handle` shape; read for all active routes via `useMatches()`. */
export type SendouRouteHandle = {
	/** i18n namespaces loaded for this route */
	i18n?: Namespace;

	/** A page naming its data in it awaits the query here (its cached value, the page having read it already). */
	breadcrumb?: (args: {
		match: { params: Params };
		t: TFunction<"common", undefined>;
	}) => BreadcrumbResult | Promise<BreadcrumbResult>;

	/** navItem active on this route, see nav-items.ts */
	navItemName?: (typeof navItems)[number]["name"];

	/**
	 * Parent layout's `<Main>` fills the whole content area (content stays centered at normal
	 * width) so a descendant like the bracket can grow wider than the page.
	 */
	mainBreakout?: boolean;

	/** The header offers the scanner's capture on this route even if this browser never captured before. */
	showScanner?: boolean;
};
