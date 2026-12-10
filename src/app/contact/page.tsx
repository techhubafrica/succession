import type { Metadata } from "next";
import { BookView } from "@/components/marketing/book-view";

export const metadata: Metadata = { title: "Contact" };

export default function Page() {
  return <BookView mode="contact" />;
}
