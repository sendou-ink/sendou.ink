/**
 * Lucide icons for Solid, rendering the same SVG as `lucide-react`. A parent can add classes to the icon it
 * renders (e.g. a button styling its `icon` prop) through {@link IconClassContext}.
 */
import type { JSX } from "@solidjs/web";
import { type Accessor, createContext, For, omit, useContext } from "solid-js";

interface IconData {
	name: string;
	aliases?: string[];
	node: Array<[string, Record<string, string>]>;
}

export interface IconProps
	extends Omit<JSX.SvgSVGAttributes<SVGSVGElement>, "class"> {
	class?: string;
	size?: number | string;
	strokeWidth?: number | string;
	color?: string;
}

export type LucideIcon = (props: IconProps) => JSX.Element;

/** Classes added to the icon rendered under it, the Solid version of cloning an icon element with a class. */
export const IconClassContext = createContext<Accessor<string | null>>(
	() => null,
);

/** Classes a parent asked for through {@link IconClassContext}, for icon components other than Lucide's. */
export function useIconClass() {
	return useContext(IconClassContext);
}

/** Creates an icon component from Lucide icon data. */
export function createIcon(data: IconData): LucideIcon {
	return (props) => {
		const iconClass = useContext(IconClassContext);
		const rest = omit(
			props,
			"size",
			"strokeWidth",
			"color",
			"class",
			"children",
		);
		const hasA11yProp = () =>
			Boolean(props.children) ||
			Object.entries(props).some(
				([key, value]) =>
					(key.startsWith("aria-") || key === "role" || key === "title") &&
					value !== null &&
					value !== undefined,
			);

		return (
			<svg
				xmlns="http://www.w3.org/2000/svg"
				width={props.size ?? 24}
				height={props.size ?? 24}
				viewBox="0 0 24 24"
				fill="none"
				stroke={props.color ?? "currentColor"}
				stroke-width={props.strokeWidth ?? 2}
				stroke-linecap="round"
				stroke-linejoin="round"
				class={mergeClasses(
					"lucide",
					`lucide-${data.name}`,
					...(data.aliases ?? []).map((alias) => `lucide-${alias}`),
					props.class,
					iconClass(),
				)}
				aria-hidden={hasA11yProp() ? undefined : "true"}
				{...rest}
			>
				<For each={data.node}>
					{([tag, attrs]) => <IconNode tag={tag} attrs={attrs} />}
				</For>
				{props.children}
			</svg>
		);
	};
}

function IconNode(props: { tag: string; attrs: Record<string, string> }) {
	switch (props.tag) {
		case "path":
			return <path {...props.attrs} />;
		case "circle":
			return <circle {...props.attrs} />;
		case "rect":
			return <rect {...props.attrs} />;
		case "line":
			return <line {...props.attrs} />;
		case "polyline":
			return <polyline {...props.attrs} />;
		case "polygon":
			return <polygon {...props.attrs} />;
		case "ellipse":
			return <ellipse {...props.attrs} />;
		default:
			throw new Error(`Unknown icon element ${props.tag}`);
	}
}

function mergeClasses(...classes: Array<string | null | undefined>) {
	const tokens = new Set<string>();
	for (const cls of classes) {
		if (typeof cls !== "string") continue;
		for (const token of cls.split(/\s+/)) {
			if (token) tokens.add(token);
		}
	}

	return [...tokens].join(" ");
}
