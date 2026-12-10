import type { Metadata } from "next";
import { BookView } from "@/components/marketing/book-view";

export const metadata: Metadata = { title: "Book a demo" };

export default function Page() {
  return <BookView />;
}
