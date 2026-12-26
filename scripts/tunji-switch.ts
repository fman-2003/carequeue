/**
 * The kill switch for Tunji, the AI assistant.
 *   npm run tunji:off   turns it off for every user, within 30 seconds
 *   npm run tunji:on    turns it back on
 *   npm run tunji:status
 */
export {};

async function main() {
  const command = process.argv[2];
  if (!["on", "off", "status"].includes(command ?? "")) {
    console.log("Usage: npm run tunji:on | tunji:off | tunji:status");
    process.exit(1);
  }
  const { connectDB } = await import("@/lib/db");
  const { default: Setting } = await import("@/lib/models/Setting");
  await connectDB();

  if (command !== "status") {
    await Setting.updateOne({ _id: "tunji" }, { $set: { enabled: command === "on" } }, { upsert: true });
  }
  const setting = await Setting.findById("tunji").lean<{ enabled: boolean; updatedAt?: Date }>();
  const on = setting?.enabled !== false;
  console.log(`Tunji is ${on ? "ON" : "OFF"}${setting?.updatedAt ? ` (changed ${setting.updatedAt.toISOString()})` : ""}.`);
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
