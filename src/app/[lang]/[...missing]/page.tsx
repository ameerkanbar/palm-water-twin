import { notFound } from "next/navigation";

// Any unknown address shows the site's own bilingual "page not found".
export default function Missing() {
  notFound();
}
