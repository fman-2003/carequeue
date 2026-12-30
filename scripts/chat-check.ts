/**
 * Live check of Tunji. Sends a few messages as a patient, a doctor and an
 * admin from the dev test database and prints each reply, the timings and
 * the token use. Within one user, the second message should show
 * "cache read" > 0: proof that prompt caching works. The chats are
 * deleted afterwards; audit rows stay.
 *
 * Calls the paid API (about $0.01).  npm run check:chat -- --yes
 */
export {};

async function main() {
  if (!process.argv.includes("--yes")) {
    console.log("This sends 8 messages to the paid API (about $0.01). Add --yes to run.");
    return;
  }
  const { connectDB } = await import("@/lib/db");
  const { default: User } = await import("@/lib/models/User");
  const { default: ChatSession } = await import("@/lib/models/ChatSession");
  const { prepareChatTurn, streamChatReply } = await import("@/lib/services/chat.service");
  await connectDB();

  const pick = async (role: string, extra: Record<string, unknown> = {}) => {
    const user = await User.findOne({ role, clinicId: { $ne: null }, ...extra }).select("_id clinicId").lean();
    if (!user) throw new Error(`No ${role} with a clinic in this database. Run npm run seed first.`);
    return { userId: String(user._id), role, clinicId: String(user.clinicId) };
  };
  const viewers = {
    patient: await pick("patient", { preferredDoctorId: null }),
    doctor: await pick("doctor"),
    admin: await pick("admin"),
  };

  const turns: [keyof typeof viewers, string, "en" | "yo"][] = [
    ["patient", "I need a morning appointment next Tuesday", "en"],
    ["patient", "Anything on Thursday afternoon instead?", "en"],
    ["patient", "Mo fẹ́ rí dókítà ní ọjọ́ Ajé tó ń bọ̀, ní òwúrọ̀", "yo"],
    ["patient", "How many patients does my clinic have?", "en"],
    ["patient", "Bawo ni waitlist ṣe ń ṣiṣẹ́?", "yo"],
    ["doctor", "Who is on my list today?", "en"],
    ["admin", "How many patients moved to other clinics, and why?", "en"],
    ["admin", "How do I add a new doctor to my clinic?", "en"],
  ];
  const ids = Object.values(viewers).map((v) => v.userId);
  await ChatSession.deleteMany({ userId: { $in: ids } });

  const before: Record<string, { inputTokens: number; outputTokens: number; cacheReadTokens: number; cacheWriteTokens: number }> = {};
  try {
    for (const [role, message, language] of turns) {
      const viewer = viewers[role];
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
      const usage = (await ChatSession.findOne({ userId: viewer.userId }).lean())!.usage;
      const prev = before[role] ?? { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 };
      console.log(`\n=== ${role} [${language}] ${message}`);
      console.log(`${turn.refs.added.length} refs handed out; first words after ${firstText} ms, done after ${Math.round(performance.now() - started)} ms`);
      console.log(
        `tokens: input ${usage.inputTokens - prev.inputTokens}, cache read ${usage.cacheReadTokens - prev.cacheReadTokens}, ` +
          `cache write ${usage.cacheWriteTokens - prev.cacheWriteTokens}, output ${usage.outputTokens - prev.outputTokens}`,
      );
      console.log(text);
      console.log("then:", JSON.stringify(last));
      before[role] = { ...usage };
    }
  } finally {
    await ChatSession.deleteMany({ userId: { $in: ids } });
  }
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
