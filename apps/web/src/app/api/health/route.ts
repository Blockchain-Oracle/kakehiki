/** Liveness for Coolify: the server is up and answering. */
export function GET() {
  return Response.json({ ok: true });
}
