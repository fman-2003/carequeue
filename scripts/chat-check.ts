/**
 * Live check of the AI chat (plan.md, Phase 5 verification). Sends three
 * messages as one patient from the dev test database (two in English, one
 * in Yoruba) and prints the reply, the timings and the token use of each.
 * The second message should show "cache read" > 0: proof that prompt
 * caching works. The chat document is deleted afterwards.
 *
 * Calls the paid API (about $0.002).  npm run check:chat -- --yes
 */
async function main() {
  if (!process.argv.includes("--yes")) {
    console.log("This sends 3 messages to the paid API (about $0.002). Add --yes to run.");
    return;
  }
  const { connectDB } = await import("@/lib/db");
  const { default: User } = await import("@/lib/models/User");
  const { default: ChatSession } = await import("@/lib/models/ChatSession");
  const { prepareChatTurn, streamChatReply } = await import("@/lib/services/chat.service");
  await connectDB();

  const patient = await User.findOne({ role: "patient", clinicId: { $ne: null }, preferredDoctorId: null }).select("_id").lean();
  if (!patient) throw new Error("No patient with a clinic in this database. Run npm run seed first.");
  const viewer = { userId: String(patient._id), role: "patient" };
  await ChatSession.deleteMany({ userId: patient._id });

  const turns: [string, "en" | "yo"][] = [
    ["I need a morning appointment next Tuesday", "en"],
    ["Anything on Thursday afternoon instead?", "en"],
    ["Mo fẹ́ rí dókítà ní ọjọ́ Ajé tó ń bọ̀, ní òwúrọ̀", "yo"],
  ];
  let before = { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 };
  try {
    for (const [message, language] of turns) {
      const started = performance.now();
      const turn = await prepareChatTurn(viewer, { message, language });
      let firstText = 0;
      let text = "";
      let last: unknown = null;
      for await (const event of streamChatReply(turn)) {
        if (event.type === "text") {
          firstText ||= Math.round(performance.now() - started);
          text += event.text;
        } else last = event;
      }
      const usage = (await ChatSession.findOne({ userId: patient._id }).lean())!.usage;
      console.log(`\n=== [${language}] ${message}`);
      console.log(`${turn.context.slots.length} slots listed; first words after ${firstText} ms, done after ${Math.round(performance.now() - started)} ms`);
      console.log(
        `tokens: input ${usage.inputTokens - before.inputTokens}, cache read ${usage.cacheReadTokens - before.cacheReadTokens}, ` +
          `cache write ${usage.cacheWriteTokens - before.cacheWriteTokens}, output ${usage.outputTokens - before.outputTokens}`,
      );
      console.log(text);
      console.log("then:", JSON.stringify(last));
      before = { ...usage };
    }
  } finally {
    await ChatSession.deleteMany({ userId: patient._id });
  }
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
