import mongoose, { Schema } from "mongoose";

/**
 * App-wide switches, one document each, keyed by name. Today there is one:
 * "tunji", the kill switch that turns the AI assistant off for everyone.
 * Flip it with `npm run tunji:off` / `npm run tunji:on`.
 */
export interface ISetting {
  _id: string;
  enabled: boolean;
  updatedAt: Date;
}

const SettingSchema = new Schema<ISetting>(
  {
    _id: { type: String, required: true },
    enabled: { type: Boolean, required: true },
  },
  { timestamps: { createdAt: false, updatedAt: true } },
);

export default (mongoose.models.Setting as mongoose.Model<ISetting>) || mongoose.model<ISetting>("Setting", SettingSchema);
