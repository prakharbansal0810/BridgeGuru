"use client";

import { useState } from "react";
import { BRIEF_FIELDS } from "@/lib/contentBrief";

/** A disclosure panel showing the standardised brief structure + a copyable
 *  sample, for the AI-polish tools in the animation studio / lesson builder. */
export function BriefHelp({ sample }: { sample: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <details className="brief-help">
      <summary>How to write your brief</summary>
      <ul className="brief-fields">
        {BRIEF_FIELDS.map((f) => (
          <li key={f.label}><b>{f.label}</b> — <span className="small dim">{f.hint}</span></li>
        ))}
      </ul>
      <div className="brief-sample">
        <pre>{sample}</pre>
        <button
          type="button"
          className="btn btn-q btn-sm"
          onClick={() => {
            navigator.clipboard?.writeText(sample).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); }, () => {});
          }}
        >
          {copied ? "Copied" : "Copy sample"}
        </button>
      </div>
    </details>
  );
}
