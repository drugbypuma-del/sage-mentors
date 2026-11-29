"use client";

import { useState } from "react";
import { Briefcase, Lock } from "lucide-react";
import type { PartnerName } from "@/lib/team";
import { PageTitle } from "@/components/ui";
import { TopThree, useTopThree } from "./TopThree";
import { BrainDump } from "./BrainDump";
import { PartnerCheckins } from "./PartnerCheckins";

export interface FollowupPrefill {
  partner: PartnerName;
  text: string;
  nonce: number;
}

export function ChiefOfStaff() {
  const top = useTopThree();
  const [prefill, setPrefill] = useState<FollowupPrefill | null>(null);

  return (
    <>
      <PageTitle icon={Briefcase} tone="ai" title="Chief of Staff" line="Your private space. Three things today. Everything else can wait.">
        <span className="flex min-h-11 items-center gap-2 rounded-xl border border-line bg-card px-3 text-sm font-bold text-ink-soft">
          <Lock size={16} aria-hidden /> Only you can see this
        </span>
      </PageTitle>

      <div className="space-y-8">
        <TopThree state={top} />

        <div className="grid gap-6 lg:grid-cols-2">
          <BrainDump
            canAddToTop={top.hasEmptySlot}
            onAddToTop={top.fillFirstEmpty}
            onFollowup={(partner, text) => setPrefill({ partner, text, nonce: Date.now() })}
          />
          <PartnerCheckins prefill={prefill} />
        </div>
      </div>
    </>
  );
}
