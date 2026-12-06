import { exportData } from "@/server/my-data";
import { owns } from "@/server/session";
import { parseNetwork } from "@/settings/device";

/** Settings → Data → Export my data: everything Kakehiki keeps about this account, as a JSON file. */
export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const net = parseNetwork(url.searchParams.get("net"));
  const owner = await owns(net, url.searchParams.get("account"));
  if (!owner)
    return Response.json(
      { error: "sign-in-needed" },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  const data = await exportData(net, owner);
  const day = new Date().toISOString().slice(0, 10);
  return new Response(JSON.stringify(data, null, 2), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="kakehiki-${net}-${owner.accountId}-${day}.json"`,
      "Cache-Control": "no-store",
    },
  });
}
