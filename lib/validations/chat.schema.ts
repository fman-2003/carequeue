import { z } from "zod";
import { LANGUAGES } from "@/lib/constants";

export const chatSchema = z.object({
  /**
   * Sent to the model as user text. The cap bounds the cost of a message
   * and how much room a prompt-injection attempt has.
   */
  message: z.string().trim().min(1, "Please type a message").max(600, "Message is too long"),
  language: z.enum(LANGUAGES).default("en"),
});
