import { notFound } from "next/navigation";

/** Development-only: throws, so the error page can be seen and captured. A 404 in production. */
export default function ThrowPage(): never {
  if (process.env.NODE_ENV === "production") notFound();
  throw new Error("Development check of the error page");
}
