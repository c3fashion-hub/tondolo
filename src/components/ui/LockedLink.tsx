import Link from "next/link";
import { FEATURES, unlockHref, type Feature } from "@/lib/plan.ts";
import { Icon } from "./Icon";
import { buttonClass } from "./Button";

// A paid-edge feature on a free wedding: still visible, with a small lock. Tapping it opens the
// upgrade screen, which names the feature. The server refuses the feature itself until it's paid.
export function LockedLink({ weddingId, feature, label, preview, size = "md", block, className }: {
  weddingId: string; feature: Feature; label?: string; preview?: boolean; size?: "md" | "sm"; block?: boolean; className?: string;
}) {
  const text = label ?? FEATURES[feature];
  return (
    <Link href={unlockHref(weddingId, feature, preview)} className={buttonClass({ variant: "secondary", size, block, className })}
      aria-label={`${text}: comes with the full app`}>
      <Icon name="lock" size={size === "sm" ? 16 : 18} />
      {text}
    </Link>
  );
}
