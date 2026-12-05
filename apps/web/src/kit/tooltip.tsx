"use client";

import { Tooltip as BaseTooltip } from "@base-ui/react/tooltip";
import type { ReactElement, ReactNode } from "react";

/**
 * A tooltip: opens at once once the pointer rests, closes 500 ms after it leaves; radius 12, 1 px border, at most
 * 350 px wide, 16 px from its trigger. The trigger is the child element itself.
 */
export function Tooltip({ content, children }: { content: ReactNode; children: ReactElement }) {
  return (
    <BaseTooltip.Root>
      <BaseTooltip.Trigger delay={0} closeDelay={500} render={children} />
      <BaseTooltip.Portal>
        <BaseTooltip.Positioner sideOffset={16} className="z-(--z-tooltip)">
          <BaseTooltip.Popup className="dropdown max-w-[350px] rounded-12! px-3 py-3 text-body-3 text-neutral1 shadow-none">
            {content}
          </BaseTooltip.Popup>
        </BaseTooltip.Positioner>
      </BaseTooltip.Portal>
    </BaseTooltip.Root>
  );
}

export const TooltipProvider = BaseTooltip.Provider;
