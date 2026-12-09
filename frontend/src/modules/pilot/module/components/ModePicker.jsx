import { Brain, Zap } from "lucide-react";
import { useMode } from "../lib/mode";
const TEXT = {
    standard: "Standard: quick and economical. Good for most questions and reports.",
    deep: "Deep: slower and uses more credits. A stronger model takes more care on hard questions and messy tables.",
};
/** Standard / Deep switch. The choice is shared by Repo-Pilot, peer reading and the briefing. */
export function ModePicker({ compact = false, tall = false }) {
    const [mode, setMode] = useMode();
    return (<div role="radiogroup" aria-label="Reasoning depth" className={`inline-flex rounded-full border border-line bg-white p-0.5 ${tall ? "h-9 items-stretch text-[13px]" : "text-[12.5px]"}`}>
      {["standard", "deep"].map((m) => (<button key={m} type="button" role="radio" aria-checked={mode === m} title={TEXT[m]} onClick={() => setMode(m)} className={`inline-flex items-center gap-1 rounded-full ${tall ? "px-3.5" : "px-2.5 py-1"} transition ${mode === m ? "bg-brand text-white" : "text-ink-soft hover:bg-gray-100"}`}>
          {m === "deep" ? <Brain size={13}/> : <Zap size={13}/>}{!compact && (m === "deep" ? "Deep" : "Standard")}
        </button>))}
    </div>);
}
