import type { Metadata } from "next";
import { ProductHero, WorksWith } from "@/components/landing/product/ProductHero";
import { Overview, Value } from "@/components/landing/product/Overview";
import { Steps } from "@/components/landing/product/Steps";
import { Trust } from "@/components/landing/product/Trust";
import { Close, Faq } from "@/components/landing/product/Faq";

export const metadata: Metadata = {
  title: "Product · CareQueue",
  description:
    "How CareQueue works: booking ahead, WhatsApp reminders, a waitlist that refills freed slots, one record per patient, and an assistant that chats in English and Yorùbá.",
};

export default function ProductPage() {
  return (
    <>
      <ProductHero />
      <WorksWith />
      <Overview />
      <Value />
      <Steps />
      <Trust />
      <Faq />
      <Close />
    </>
  );
}
