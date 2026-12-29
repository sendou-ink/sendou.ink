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

/**
 * The `breadcrumb` export of a route file, shown in the header. One naming the page's data awaits the page's query
 * (its cached value, the page having read it already).
 */
export type RouteBreadcrumb = (
	params: Record<string, string>,
) => BreadcrumbResult | Promise<BreadcrumbResult>;
