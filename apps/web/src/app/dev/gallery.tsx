"use client";

import { Bell, Settings } from "lucide-react";
import { type ReactNode, useState } from "react";
import { toast } from "sonner";
import { Button, type ButtonEmphasis, type ButtonSize, type ButtonVariant } from "@/kit/button";
import { IconButton } from "@/kit/icon-button";
import { Kbd } from "@/kit/kbd";
import { Segmented } from "@/kit/segmented";
import { Modal, Sheet } from "@/kit/sheet";
import { Switch } from "@/kit/switch";
import { Tooltip } from "@/kit/tooltip";
import { pageStatus, usePageStatus } from "@/live/page-status";
import { notify } from "@/shell/alerts";

const VARIANTS: ButtonVariant[] = ["default", "branded", "critical", "warning"];
const EMPHASES: ButtonEmphasis[] = ["primary", "secondary", "tertiary", "text"];
const SIZES: ButtonSize[] = ["xxsmall", "xsmall", "small", "medium", "large"];

/** Development-only: the kit in every state, to check against the look in light and dark at any width. */
export function Gallery() {
  const [checked, setChecked] = useState(true);
  const [segment, setSegment] = useState<"a" | "b" | "c">("a");
  const [modal, setModal] = useState(false);
  const [sheet, setSheet] = useState(false);
  const { maintenance } = usePageStatus();

  return (
    <main className="mx-auto flex max-w-[1200px] flex-col gap-10 px-4 py-10">
      <h1 className="text-heading-2">Kit</h1>

      <Block title="Buttons · variant × emphasis">
        {VARIANTS.map((variant) => (
          <div key={variant} className="flex flex-wrap gap-2">
            {EMPHASES.map((emphasis) => (
              <Button key={emphasis} variant={variant} emphasis={emphasis}>
                {variant} {emphasis}
              </Button>
            ))}
          </div>
        ))}
      </Block>

      <Block title="Buttons · sizes, loading, disabled">
        <div className="flex flex-wrap items-center gap-2">
          {SIZES.map((size) => (
            <Button key={size} size={size} variant="branded">
              {size}
            </Button>
          ))}
          <Button loading>Loading</Button>
          <Button disabled>Disabled</Button>
        </div>
      </Block>

      <Block title="Icon buttons, key hint, tooltip">
        <div className="flex items-center gap-2">
          <IconButton label="Notifications">
            <Bell />
          </IconButton>
          <IconButton label="Settings" size="small">
            <Settings />
          </IconButton>
          <Kbd>/</Kbd>
          <Tooltip content="Opens at once, closes 500 ms after the pointer leaves.">
            <Button emphasis="tertiary" size="small">
              Hover me
            </Button>
          </Tooltip>
        </div>
      </Block>

      <Block title="Switch and segmented control">
        <div className="flex flex-wrap items-center gap-4">
          <Switch label="Default" checked={checked} onCheckedChange={setChecked} />
          <Switch label="Branded" branded checked={checked} onCheckedChange={setChecked} />
          <Switch label="Disabled" disabled checked={checked} onCheckedChange={setChecked} />
          <Segmented
            label="Choice"
            value={segment}
            onValueChange={setSegment}
            options={[
              { value: "a", label: "First" },
              { value: "b", label: "Second" },
              { value: "c", label: "Third" },
            ]}
          />
        </div>
      </Block>

      <Block title="Modal, sheet, toasts, alerts">
        <div className="flex flex-wrap gap-2">
          <Button emphasis="secondary" onClick={() => setModal(true)}>
            Modal
          </Button>
          <Button emphasis="secondary" onClick={() => setSheet(true)}>
            Sheet
          </Button>
          <Button emphasis="secondary" onClick={() => toast("Switched to Testnet")}>
            Toast
          </Button>
          <Button
            emphasis="secondary"
            onClick={() => toast.error("Couldn't reach the wallet", { description: "Nothing was sent." })}
          >
            Error toast
          </Button>
          <Button
            emphasis="secondary"
            onClick={() => notify({ title: "Round settled", body: "BTC 12:05 · Up won" })}
          >
            Alert
          </Button>
          <Button
            variant="critical"
            emphasis="secondary"
            onClick={() =>
              notify({ title: "Health 1.15", body: "Your HBAR loan is near its limit", critical: true })
            }
          >
            Critical alert
          </Button>
        </div>
      </Block>

      <Block title="Page notices (the data layer sets these)">
        <div className="flex flex-wrap gap-2">
          <Button emphasis="secondary" onClick={() => pageStatus.setMaintenance(!maintenance)}>
            {maintenance ? "End maintenance" : "Maintenance"}
          </Button>
          <Button emphasis="secondary" onClick={() => pageStatus.rateLimited(30)}>
            Rate-limited 30 s
          </Button>
        </div>
      </Block>

      <Modal
        open={modal}
        onOpenChange={setModal}
        title="A short task"
        description="One outcome, then it closes."
      >
        <Button fill size="large" onClick={() => setModal(false)}>
          Done
        </Button>
      </Modal>
      <Sheet open={sheet} onOpenChange={setSheet} title="A sheet">
        <p className="pb-4 text-body-2 text-neutral2">Swipe down, press Escape or tap outside to close.</p>
      </Sheet>
    </main>
  );
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-body-3 text-neutral2">{title}</h2>
      {children}
    </section>
  );
}
