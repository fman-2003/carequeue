import type { Metadata } from "next";
import { Hero } from "@/components/landing/home/Hero";
import { Why } from "@/components/landing/home/Why";
import { Numbers } from "@/components/landing/home/Numbers";
import { Flow } from "@/components/landing/home/Flow";
import { Statement } from "@/components/landing/home/Statement";
import { WordRow } from "@/components/landing/scroll";
import { WORD_ROWS } from "@/components/landing/content";

export const metadata: Metadata = {
  title: "CareQueue · Book clinic visits ahead in Nigeria",
  description:
    "Book a doctor and a time from your phone, in English or Yorùbá. WhatsApp reminders, a waitlist for earlier slots, and one record that follows you to any clinic.",
};

export default function HomePage() {
  return (
    <>
      <Hero />
      <WordRow words={WORD_ROWS.home} />
      <Why />
      <Numbers />
      <Flow />
      <Statement />
    </>
  );
}
