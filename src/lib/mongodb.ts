import { MongoClient, type Db } from "mongodb";

const databaseName = process.env.MONGODB_DB ?? "neet_tracker";

declare global {
  var mongoClientPromise: Promise<MongoClient> | undefined;
}

export async function getDatabase(): Promise<Db> {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error("Missing MONGODB_URI environment variable.");
  }

  const clientPromise =
    global.mongoClientPromise ??
    new MongoClient(uri, { serverSelectionTimeoutMS: 8000 }).connect();

  if (process.env.NODE_ENV !== "production") {
    global.mongoClientPromise = clientPromise;
  }

  const client = await clientPromise;
  return client.db(databaseName);
}
