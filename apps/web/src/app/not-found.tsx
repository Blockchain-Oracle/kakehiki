import { SYSTEM } from "@/copy/web";
import { ButtonLink } from "@/kit/button";
import { OpenSearchButton } from "@/shell/open-search-button";
import { TABS } from "@/shell/places";
import { SystemMessage } from "@/shell/system-message";

export default function NotFound() {
  return (
    <SystemMessage
      title={SYSTEM.notFoundTitle}
      body={SYSTEM.notFoundBody}
      actions={
        <>
          {TABS.slice(0, 2).map((tab, index) => (
            <ButtonLink key={tab.href} href={tab.href} emphasis={index === 0 ? "primary" : "secondary"}>
              {tab.label}
            </ButtonLink>
          ))}
          <OpenSearchButton />
        </>
      }
    />
  );
}
