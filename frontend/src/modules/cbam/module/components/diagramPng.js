import { createElement } from "react";
import { createRoot } from "react-dom/client";
import { FlowDiagram } from "./FlowDiagram";
import { layoutDiagram } from "./flowDiagramLayout";
import { svgToImage } from "./diagramExport";
import { routesOf } from "./routes";

const frame = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));

/** The production-route diagram of a report as a PNG data URL, drawn by the same component as the Diagram view. Null when the route is empty. */
export async function routeDiagramPng(doc) {
  const routes = routesOf(doc);
  const route = routes.find((r) => r.id === doc.route_id) ?? routes[0];
  if (!route?.nodes?.length) return null;
  const flowDoc = { ...doc, flow: route };
  const finalName = doc.products.filter((p) => route.final_product_ids.includes(p.id)).map((p) => p.name).join(", ");
  const host = Object.assign(document.createElement("div"), { style: "position:fixed;left:-10000px;top:0;width:4000px;pointer-events:none" });
  document.body.appendChild(host);
  const root = createRoot(host);
  try {
    root.render(createElement(FlowDiagram, { doc: flowDoc, title: finalName ? `${route.name} → ${finalName}` : route.name }));
    await frame();
    const svg = host.querySelector(".overflow-auto > svg");
    const { width, height } = layoutDiagram(flowDoc);
    return svg ? await svgToImage(svg, width, height) : null;
  } finally {
    root.unmount();
    host.remove();
  }
}
