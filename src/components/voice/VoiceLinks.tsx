"use client";

import { useState } from "react";
import Link from "next/link";
import { Button, LockedLink, buttonClass } from "@/components/ui";
import { AskSheet } from "./AskSheet";

// On the Overview: play this week's briefing (the couple) and ask a question (the couple and planner).
// Both come with the full app; on a free wedding they show with a lock.
export function VoiceLinks({ weddingId, couple, unlocked, preview = false }: { weddingId: string; couple: boolean; unlocked: boolean; preview?: boolean }) {
  const [asking, setAsking] = useState(false);
  if (!unlocked) {
    return (
      <section className="tn-stack" aria-label="Briefing and questions" style={{ gap: 10 }}>
        {couple ? <LockedLink weddingId={weddingId} feature="briefing" label="Play this week’s briefing" block preview={preview} /> : null}
        <LockedLink weddingId={weddingId} feature="briefing" label="Ask a question" block preview={preview} />
      </section>
    );
  }
  return (
    <section className="tn-stack" aria-label="Briefing and questions" style={{ gap: 10 }}>
      {couple ? (
        <Link href={preview ? "/dev/money?screen=briefing" : `/w/${weddingId}/briefing`} className={buttonClass({ block: true })}>
          Play this week&rsquo;s briefing
        </Link>
      ) : null}
      <Button variant="secondary" block icon="mic" onClick={() => setAsking(true)}>Ask a question</Button>
      <AskSheet weddingId={weddingId} open={asking} onClose={() => setAsking(false)} preview={preview} />
    </section>
  );
}
