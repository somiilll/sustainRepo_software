import { createElement } from "react";

/** SVG tags built without JSX children. The dev-only visual-edits plugin wraps every `{expression}` child of a lowercase JSX tag in an HTML <span>, which SVG does not draw. */
const tag = (name) => (props) => createElement(name, props);
export const Svg = tag("svg");
export const G = tag("g");
export const SvgText = tag("text");
export const Defs = tag("defs");
export const Title = tag("title");
