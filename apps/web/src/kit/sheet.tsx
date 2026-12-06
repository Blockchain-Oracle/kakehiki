"use client";

import { Dialog } from "@base-ui/react/dialog";
import { Drawer } from "@base-ui/react/drawer";
import { X } from "lucide-react";
import type { ReactNode, RefObject } from "react";
import { cn } from "./cn";
import { IconButton } from "./icon-button";
import { useIsPhone } from "./use-media-query";

/**
 * A bottom sheet (phones): every menu, panel and modal becomes one under 640 px. A grab handle on top; swipe down,
 * Escape or a tap outside closes it.
 */
export function Sheet({
  open,
  onOpenChange,
  title,
  hideTitle = false,
  initialFocus,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  /** The title still names the sheet for screen readers; the content shows its own heading. */
  hideTitle?: boolean;
  /** What takes focus when it opens (a search box); by default the sheet itself, so no keyboard pops up. */
  initialFocus?: RefObject<HTMLElement | null>;
  children: ReactNode;
}) {
  return (
    <Drawer.Root open={open} onOpenChange={(next) => onOpenChange(next)}>
      <Drawer.Portal>
        <Drawer.Backdrop className="sheet-backdrop" />
        <Drawer.Viewport className="sheet-viewport">
          <Drawer.Popup className="sheet" initialFocus={initialFocus}>
            <div aria-hidden className="mx-auto mt-2 h-1 w-8 rounded-full bg-neutral3" />
            <Drawer.Content className="px-4 pt-3 pb-4">
              <Drawer.Title className={cn("pb-3 text-subheading-1", hideTitle && "sr-only")}>
                {title}
              </Drawer.Title>
              {children}
            </Drawer.Content>
          </Drawer.Popup>
        </Drawer.Viewport>
      </Drawer.Portal>
    </Drawer.Root>
  );
}

/**
 * A modal for one short task with one outcome (switch network, confirm): 420 px, radius 16, centred, with a close
 * button; a bottom sheet on phones. It never closes between the steps of its task.
 */
export function Modal({
  open,
  onOpenChange,
  title,
  description,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: ReactNode;
  children: ReactNode;
}) {
  const phone = useIsPhone();
  if (phone) {
    return (
      <Sheet open={open} onOpenChange={onOpenChange} title={title}>
        {description ? <div className="pb-4 text-body-3 text-neutral2">{description}</div> : null}
        {children}
      </Sheet>
    );
  }
  return (
    <Dialog.Root open={open} onOpenChange={(next) => onOpenChange(next)}>
      <Dialog.Portal>
        <Dialog.Backdrop className="modal-backdrop" />
        <Dialog.Popup className="modal p-4">
          <div className="flex items-start justify-between gap-4 pb-2">
            <Dialog.Title className="pt-2 text-subheading-1">{title}</Dialog.Title>
            <Dialog.Close render={<IconButton label="Close" size="small" />}>
              <X />
            </Dialog.Close>
          </div>
          {description ? (
            <Dialog.Description className="pb-4 text-body-3 text-neutral2">{description}</Dialog.Description>
          ) : null}
          {children}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
