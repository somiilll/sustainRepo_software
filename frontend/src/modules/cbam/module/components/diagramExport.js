const NS = "http://www.w3.org/2000/svg";

function serialise(svg, w, h) {
  const clone = svg.cloneNode(true);
  clone.setAttribute("xmlns", NS);
  clone.setAttribute("width", w);
  clone.setAttribute("height", h);
  clone.setAttribute("font-family", "Arial, Helvetica, sans-serif");
  const bg = document.createElementNS(NS, "rect");
  [["x", 0], ["y", 0], ["width", w], ["height", h], ["fill", "#ffffff"]].forEach(([k, v]) => bg.setAttribute(k, v));
  clone.insertBefore(bg, clone.firstChild);
  return new XMLSerializer().serializeToString(clone);
}

/** Draw the diagram SVG onto a canvas and return it as an image data URL. */
export function svgToImage(svg, w, h, type = "image/png", scale = 2) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = w * scale;
      canvas.height = h * scale;
      const ctx = canvas.getContext("2d");
      ctx.scale(scale, scale);
      ctx.drawImage(img, 0, 0, w, h);
      resolve(canvas.toDataURL(type, 0.92));
    };
    img.onerror = () => reject(new Error("Could not draw the diagram"));
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(serialise(svg, w, h))}`;
  });
}

const fileSafe = (name) => (name || "production-route").replace(/[^\w-]+/g, "-").replace(/^-+|-+$/g, "");

export async function downloadPng(svg, w, h, name) {
  const a = document.createElement("a");
  a.href = await svgToImage(svg, w, h);
  a.download = `${fileSafe(name)}.png`;
  a.click();
}

export async function downloadPdf(svg, w, h, name) {
  const { jsPDF } = await import("jspdf");
  const pdf = new jsPDF({ orientation: w > h ? "l" : "p", unit: "px", format: [w, h] });
  pdf.addImage(await svgToImage(svg, w, h, "image/jpeg"), "JPEG", 0, 0, w, h);
  pdf.save(`${fileSafe(name)}.pdf`);
}
