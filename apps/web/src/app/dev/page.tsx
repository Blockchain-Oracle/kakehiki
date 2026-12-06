import { notFound } from "next/navigation";
import { Gallery } from "./gallery";

/** The component gallery: every kit part in its states, for development builds only (never in production). */
export default function DevPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return <Gallery />;
}
