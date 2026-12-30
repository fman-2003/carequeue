import { NextRequest, NextResponse } from "next/server";
import { trainModel } from "@/lib/services/prediction.service";
import { rejectUnlessCron } from "@/lib/security/cron";
import { handleRouteError } from "@/lib/security/errors";

/**
 * Weekly retrain.
 *
 * Nothing retrained the model before this: it could only be built by an
 * admin pressing a button, and the result lived in one process's memory.
 * A scheduled run keeps the stored model current as more appointments
 * close, which is the whole premise of the feature — the model is
 * supposed to get better as the clinic accumulates history.
 */

// Training is CPU-bound and runs for longer than a normal request. With
// Fluid compute (on in vercel.json) the Hobby plan allows up to 300
// seconds, so this is the most Hobby gives. Without Fluid compute Hobby
// stops functions much sooner.
export const maxDuration = 300;

export async function GET(req: NextRequest) {
  const denied = rejectUnlessCron(req, "retrain-model");
  if (denied) return denied;

  try {
    const result = await trainModel();

    if (!result) {
      // Not an error: a young clinic simply has no history yet.
      return NextResponse.json({
        message: "Skipped — not enough closed appointments to train yet",
        trained: false,
      });
    }

    return NextResponse.json({
      message: "Model retrained",
      trained: true,
      ...result,
    });
  } catch (err) {
    return handleRouteError("cron/retrain-model", err);
  }
}
