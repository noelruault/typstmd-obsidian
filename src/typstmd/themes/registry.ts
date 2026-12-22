// Lists every built-in theme; add a line here when adding a .typ file.
import type { Theme } from "./index";
import t0 from "./academic.typ" with { type: "text" };
import t1 from "./aitelier.typ" with { type: "text" };
import t2 from "./default.typ" with { type: "text" };
import t3 from "./ieee.typ" with { type: "text" };
import t4 from "./report.typ" with { type: "text" };
import t5 from "./typstmd.typ" with { type: "text" };
export const allThemes: Theme[] = [
  { id: "academic", name: "Academic", template: t0, fonts: { assets: ["text"] } },
  { id: "aitelier", name: "Aitelier", template: t1, fonts: { assets: ["text"] } },
  { id: "default", name: "Default", template: t2, fonts: { assets: ["text"] } },
  { id: "ieee", name: "Ieee", template: t3, fonts: { assets: ["text"] } },
  { id: "report", name: "Report", template: t4, fonts: { assets: ["text"] } },
  { id: "typstmd", name: "Typstmd", template: t5, fonts: { assets: ["text"] } },
];
