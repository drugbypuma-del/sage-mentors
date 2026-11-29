"use client";

import { useState } from "react";
import { Briefcase, Users } from "lucide-react";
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
      <PageTitle icon={Briefcase} tone="ai" title="Chief of Staff" line="Three things today. Everything else can wait.">
        <span className="flex min-h-11 items-center gap-2 rounded-xl border border-ai bg-ai-soft px-3 text-sm font-bold text-ai">
          <Users size={16} aria-hidden /> Managed by Dario · Shared with all partners for continuity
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
