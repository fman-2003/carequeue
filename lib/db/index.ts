import mongoose from "mongoose";

const MONGODB_URI = process.env.MONGODB_URI!;

if (!MONGODB_URI) {
  throw new Error("MONGODB_URI is not defined");
}

declare global {
  var mongooseCache: {
    conn: mongoose.Connection | null;
    promise: Promise<mongoose.Connection> | null;
  };
}

const cached = global.mongooseCache || { conn: null, promise: null };
global.mongooseCache = cached;

export async function connectDB() {
  // return immediately if already connected
  if (cached.conn) {
    return cached.conn;
  }

  // wait if connection still in progress so as not to start another one
  if (!cached.promise) {
    cached.promise = mongoose
      .connect(MONGODB_URI, {
        serverSelectionTimeoutMS: 20000, // wait up to 20s to find a server
        socketTimeoutMS: 45000, // wait up to 45s for operations
        family: 4, // force IPv4 — fixes most DNS issues in Nigeria
        // In production, indexes and collections are made by `npm run db:indexes`
        // in CI, not at each server start: starts are faster, and the app's
        // database user needs no rights to change indexes.
        autoIndex: process.env.NODE_ENV !== "production",
        autoCreate: process.env.NODE_ENV !== "production",
      })
      .then((m) => {
        console.log("Connected to MongoDB");
        return m.connection;
      })
      .catch((err) => {
        // Forget the failed attempt, so the next request tries again.
        // Kept, it would fail every request on this server until it restarts,
        // and with Fluid compute a server can live for hours.
        cached.promise = null;
        console.error("[db] connect failed:", err instanceof Error ? err.message : err);
        throw err;
      });
  }

  cached.conn = await cached.promise;
  return cached.conn;
}

/** A document id as the services pass it around: an ObjectId, or its 24-character string. */
export type Id = string | mongoose.Types.ObjectId;
