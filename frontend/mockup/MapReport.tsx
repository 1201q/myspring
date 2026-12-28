import { useLayoutEffect, useRef } from "react";
import template from "./report/index.html?raw";
import scroll from "../src/styles/scroll.css?raw";
import embedded from "./map-report.css?raw";

export const reportSamples = ["1120065000", "1153059500", "1174070000", "seoul", "11110", "1111060000"];
const sources = import.meta.glob<string>("./report/*.{css,js}", {
  eager: true, query: "?raw", import: "default",
});

// Keep the comparison page's styles and DOM queries isolated from the map.
function documentFor(sample: number) {
  const scripts: string[] = [];
  const page = template
    .replace(/<link rel="stylesheet" href="([^"]+)">/g, (tag, file) =>
      file.startsWith("../") ? tag : `<style>${sources["./report/" + file]}</style>`)
    .replace(/<script defer src="([^"]+)"><\/script>/g, (_, file) => {
      scripts.push(sources["./report/" + file]);
      return "";
    });
  return page.replace("</head>", () => `<style>${scroll}\n${embedded}</style></head>`)
    .replace("<body>", `<body data-sample="${sample}">`)
    .replace("</body>", () => `<script>${scripts.join("\n;\n")}</script></body>`);
}
const pages = reportSamples.map((_, i) => documentFor(i));

type Props = {
  sample: number;
  mobile: boolean;
  theme: string;
  onBack(): void;
  onFocus(): void;
  onClose(): void;
  onExplore(target: DOMStringMap): void;
};

export default function MapReport(props: Props) {
  const frame = useRef<HTMLIFrameElement>(null);
  const sync = () => {
    const doc = frame.current?.contentDocument;
    if (!doc?.body) return;
    doc.body.classList.toggle("light", props.theme === "light");
    doc.body.classList.toggle("mobileSheet", props.mobile);
    const tokens = getComputedStyle(frame.current!);
    for (const key of ["--radius-pill", "--fill-pressed", "--ink-subtle"]) {
      doc.documentElement.style.setProperty(key, tokens.getPropertyValue(key));
    }
    doc.onkeydown = event => { if (event.key === "Escape") props.onBack(); };
    if (!doc.body.dataset.levelListener) {
      doc.body.dataset.levelListener = "true";
      doc.addEventListener("open-seoul-report", () => props.onExplore({level: "seoul"}));
    }
    doc.onclick = event => {
      const target = (event.target as Element).closest<HTMLElement>("[data-explore]");
      if (target) props.onExplore(target.dataset);
      const action = (event.target as Element).closest<HTMLElement>("[data-action]")?.dataset.action;
      if (action === "back") props.onBack();
      if (action === "focus") props.onFocus();
      if (action === "close") props.onClose();
      if (action === "copy") {
        const url = new URL(location.href);
        url.searchParams.delete(props.sample >= 3 ? "dong" : "level");
        url.searchParams.set(props.sample >= 3 ? "level" : "dong", reportSamples[props.sample]);
        url.searchParams.set("variant", doc.querySelector(".variant")!.id);
        url.hash = doc.querySelector(".variant .tabs [aria-current=true]")?.getAttribute("href") ?? "";
        const button = doc.querySelector<HTMLElement>(".variant [data-action=copy]")!;
        const notify = (text: string) => {
          const old = button.innerHTML;
          button.textContent = text;
          setTimeout(() => { button.innerHTML = old; }, 1200);
        };
        navigator.clipboard.writeText(url.href).then(() => notify("✓"), () => window.prompt("링크 복사", url.href));
      }
    };
  };
  useLayoutEffect(sync);
  return <iframe ref={frame} srcDoc={pages[props.sample]} title="지역별 상권 리포트"
    onLoad={sync} style={{display:"block",border:0,width:"100%",minHeight:0,
      height: props.mobile ? "100%" : "calc(100dvh - 78px)"}} />;
}
