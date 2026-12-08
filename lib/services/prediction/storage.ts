import * as tf from "@tensorflow/tfjs";
import { connectDB } from "@/lib/db";
import PredictionModel, { NO_SHOW_MODEL } from "@/lib/models/PredictionModel";

export { NO_SHOW_MODEL };

/**
 * A TensorFlow.js IOHandler backed by MongoDB.
 *
 * tf.js talks to storage through the `save`/`load` pair below, so the
 * same `model.save()` / `tf.loadLayersModel()` calls work against Mongo
 * with no special-casing at the call site.
 */


export interface ModelMetadata {
  version: number;
  trainedAt: Date;
  sampleCount: number;
  positiveRate: number;
  threshold: number;
  metrics?: Readonly<Record<string, number>>;
}

/** Everything about the stored model except the weights themselves. */
type StoredModelDoc = {
  version: number;
  modelTopology: unknown;
  weightSpecs: unknown[];
  weightData: Buffer;
  format?: string;
  generatedBy?: string;
  convertedBy?: string;
  trainedAt: Date;
  sampleCount: number;
  positiveRate: number;
  threshold: number;
  metrics?: Readonly<Record<string, number>>;
};

/**
 * Node Buffers are views into a larger pooled ArrayBuffer, so handing
 * `buffer.buffer` straight to tf.js would expose neighbouring memory and
 * produce garbage weights. Copy out just this Buffer's bytes.
 */
function toArrayBuffer(data: Buffer | { buffer: Uint8Array; position: number }): ArrayBuffer {
  // A `.lean()` read returns the BSON Binary wrapper, not a Buffer. Its
  // bytes are in `.buffer`, and `.position` is how many are used.
  // Treating the wrapper as a Buffer gave 0 bytes, so a fresh process
  // could never load the stored model.
  // ArrayBuffer.isView, not instanceof: it also works across JS realms (tests).
  const bytes = ArrayBuffer.isView(data) ? data : data.buffer.subarray(0, data.position);
  const copy = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(copy).set(bytes);
  return copy;
}

export function mongoSaveHandler(
  name: string,
  meta: Omit<ModelMetadata, "version" | "trainedAt">,
): tf.io.IOHandler {
  return {
    async save(artifacts: tf.io.ModelArtifacts): Promise<tf.io.SaveResult> {
      await connectDB();

      const weightData = Buffer.from(artifacts.weightData as ArrayBuffer);

      // Bump the version on every save so warm instances holding an older
      // copy can notice and reload.
      const existing = await PredictionModel.findOne({ name })
        .select("version")
        .lean<{ version?: number }>();

      const doc = await PredictionModel.findOneAndUpdate(
        { name },
        {
          $set: {
            version: (existing?.version ?? 0) + 1,
            modelTopology: artifacts.modelTopology,
            weightSpecs: artifacts.weightSpecs,
            weightData,
            format: artifacts.format,
            generatedBy: artifacts.generatedBy,
            convertedBy: artifacts.convertedBy,
            trainedAt: new Date(),
            sampleCount: meta.sampleCount,
            positiveRate: meta.positiveRate,
            threshold: meta.threshold,
            metrics: meta.metrics,
          },
        },
        { upsert: true, returnDocument: "after", setDefaultsOnInsert: true },
      );

      return {
        modelArtifactsInfo: {
          dateSaved: doc.trainedAt,
          modelTopologyType: "JSON",
          weightDataBytes: weightData.byteLength,
        },
      };
    },
  };
}

export function mongoLoadHandler(stored: StoredModelDoc): tf.io.IOHandler {
  return {
    async load(): Promise<tf.io.ModelArtifacts> {
      return {
        modelTopology: stored.modelTopology as tf.io.ModelArtifacts["modelTopology"],
        weightSpecs: stored.weightSpecs as tf.io.WeightsManifestEntry[],
        weightData: toArrayBuffer(stored.weightData),
        format: stored.format,
        generatedBy: stored.generatedBy,
        convertedBy: stored.convertedBy,
      };
    },
  };
}

/** Reads the stored model document, weights included. */
export async function readStoredModel(
  name: string,
): Promise<StoredModelDoc | null> {
  await connectDB();
  return await PredictionModel.findOne({ name }).lean<StoredModelDoc | null>();
}

/**
 * Reads only the version, so a warm instance can check whether its cached
 * model is stale without pulling the weights over the wire every time.
 */
export async function readStoredVersion(name: string): Promise<number | null> {
  await connectDB();
  const doc = await PredictionModel.findOne({ name })
    .select("version")
    .lean<{ version?: number } | null>();
  return doc?.version ?? null;
}
