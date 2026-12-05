"use client";

import { Popover } from "@base-ui/react/popover";
import { cloneElement, type ReactElement, type ReactNode } from "react";
import { cn } from "./cn";
import { Sheet } from "./sheet";
import { useIsPhone } from "./use-media-query";

/**
 * A menu or panel anchored to its trigger: a popover on wider screens (radius 16, 1 px border, scales in from 0.95
 * over 100 ms) and a bottom sheet on phones, as every menu in the look is. Controlled, so other places can open it
 * (the palette, a condition's fix).
 */
export function Dropdown({
  open,
  onOpenChange,
  trigger,
  title,
  children,
  className,
  popupClassName = "dropdown",
  align = "end",
  sideOffset = 8,
  openOnHover = false,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The button that opens it; it receives the open state as `data-popup-open`. */
  trigger: ReactElement<Record<string, unknown>>;
  /** Names the sheet for screen readers on phones; the content shows its own heading. */
  title: string;
  children: ReactNode;
  className?: string;
  /** The popup's surface: `dropdown` for menus, `panel` for the account panel. */
  popupClassName?: string;
  align?: "start" | "center" | "end";
  sideOffset?: number;
  /** Opens while the pointer rests on the trigger (the product menu): 75 ms in, 150 ms out. */
  openOnHover?: boolean;
}) {
  const phone = useIsPhone();
  if (phone) {
    return (
      <>
        {cloneElement(trigger, {
          onClick: () => onOpenChange(!open),
          "aria-haspopup": "dialog",
          "aria-expanded": open,
          "data-popup-open": open ? "" : undefined,
        })}
        <Sheet open={open} onOpenChange={onOpenChange} title={title} hideTitle>
          {children}
        </Sheet>
      </>
    );
  }
  return (
    <Popover.Root open={open} onOpenChange={(next) => onOpenChange(next)}>
      <Popover.Trigger
        render={trigger}
        openOnHover={openOnHover}
        delay={openOnHover ? 75 : undefined}
        closeDelay={openOnHover ? 150 : undefined}
      />
      <Popover.Portal>
        <Popover.Positioner side="bottom" align={align} sideOffset={sideOffset} className="z-(--z-dropdown)">
          <Popover.Popup className={cn(popupClassName, className)}>{children}</Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
