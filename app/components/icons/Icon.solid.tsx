/**
 * Lucide icons for Solid, rendering the same SVG as `lucide-react`. A parent can add classes to the icon it
 * renders (e.g. a button styling its `icon` prop) through {@link IconClassContext}.
 */
import { dynamic, type JSX } from "@solidjs/web";
import {
	type Accessor,
	children,
	createContext,
	omit,
	useContext,
} from "solid-js";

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
	const baseClass = [
		"lucide",
		`lucide-${data.name}`,
		...(data.aliases ?? []).map((alias) => `lucide-${alias}`),
	].join(" ");
	// static markup: no component or reactive node per path, the icon data never changes
	const innerMarkup = data.node
		.map(([tag, attrs]) => nodeMarkup(tag, attrs))
		.join("");
	const nodeElements = data.node.map(([tag, attrs]) => ({
		Element: dynamic(() => tag, { static: true }),
		attrs,
	}));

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
			Object.keys(props).some(
				(key) =>
					(key.startsWith("aria-") || key === "role" || key === "title") &&
					props[key as keyof IconProps] !== null &&
					props[key as keyof IconProps] !== undefined,
			);
		const size = () => props.size ?? 24;
		const stroke = () => props.color ?? "currentColor";
		const strokeWidth = () => props.strokeWidth ?? 2;
		const svgClass = () => mergeClasses(baseClass, props.class, iconClass());

		// JSX children (e.g. a `<title>`) follow the icon's own nodes, as in `lucide-react`; a static
		// check of the props' shape, the usual icon without them keeps the static markup
		if ("children" in props) {
			const extraChildren = children(() => props.children);

			return (
				<svg
					xmlns="http://www.w3.org/2000/svg"
					width={size()}
					height={size()}
					viewBox="0 0 24 24"
					fill="none"
					stroke={stroke()}
					stroke-width={strokeWidth()}
					stroke-linecap="round"
					stroke-linejoin="round"
					class={svgClass()}
					aria-hidden={
						extraChildren.toArray().length > 0 || hasA11yProp()
							? undefined
							: "true"
					}
					{...rest}
				>
					{nodeElements.map(({ Element, attrs }) => (
						<Element {...attrs} />
					))}
					{extraChildren()}
				</svg>
			);
		}

		return (
			<svg
				xmlns="http://www.w3.org/2000/svg"
				width={size()}
				height={size()}
				viewBox="0 0 24 24"
				fill="none"
				stroke={stroke()}
				stroke-width={strokeWidth()}
				stroke-linecap="round"
				stroke-linejoin="round"
				class={svgClass()}
				aria-hidden={hasA11yProp() ? undefined : "true"}
				{...rest}
				innerHTML={innerMarkup}
			/>
		);
	};
}

function nodeMarkup(tag: string, attrs: Record<string, string>) {
	const attributes = Object.entries(attrs)
		.map(([name, value]) => `${name}="${value.replaceAll('"', "&quot;")}"`)
		.join(" ");

	return `<${tag} ${attributes}></${tag}>`;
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
