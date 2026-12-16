import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { MongoClient, type Db } from "mongodb";

const databaseName = process.env.MONGODB_DB ?? "neet_tracker";
const execFileAsync = promisify(execFile);

declare global {
  var mongoClientPromise: Promise<MongoClient> | undefined;
}

type MongoSrvRecord = {
  NameTarget: string;
  Port: number;
};

function isSrvDnsError(error: unknown): boolean {
  if (typeof error !== "object" || error === null) {
    return false;
  }
  const dnsError = error as NodeJS.ErrnoException;
  return (
    (dnsError.syscall === "querySrv" || dnsError.syscall === "queryTxt") &&
    ["ECONNREFUSED", "ETIMEOUT", "ENOTFOUND", "EAI_AGAIN"].includes(
      dnsError.code ?? "",
    )
  );
}

async function resolveWindowsSrvUri(uri: string): Promise<string> {
  const srvHost = new URL(uri).hostname.replace(/\.$/, "");
  const script = [
    "$ErrorActionPreference = 'Stop'",
    "$srv = @(Resolve-DnsName -Name (('_mongodb._tcp.' + $env:NEET_TRACK_MONGO_SRV_HOST)) -Type SRV -ErrorAction Stop | Select-Object NameTarget, Port)",
    "$txt = @(Resolve-DnsName -Name $env:NEET_TRACK_MONGO_SRV_HOST -Type TXT -ErrorAction SilentlyContinue | ForEach-Object { $_.Strings -join '' })",
    "[pscustomobject]@{ srv = $srv; txt = $txt } | ConvertTo-Json -Compress -Depth 4",
  ].join("; ");
  const { stdout } = await execFileAsync(
    "powershell.exe",
    ["-NoLogo", "-NoProfile", "-NonInteractive", "-Command", script],
    {
      encoding: "utf8",
      env: {
        ...process.env,
        NEET_TRACK_MONGO_SRV_HOST: srvHost,
      },
      maxBuffer: 16 * 1024,
      timeout: 8000,
      windowsHide: true,
    },
  );
  const records = JSON.parse(stdout) as {
    srv?: MongoSrvRecord | MongoSrvRecord[];
    txt?: string | string[];
  };
  const srvRecords = Array.isArray(records.srv)
    ? records.srv
    : records.srv
      ? [records.srv]
      : [];
  const txtRecords = Array.isArray(records.txt)
    ? records.txt
    : records.txt
      ? [records.txt]
      : [];

  if (srvRecords.length === 0 || txtRecords.length > 1) {
    throw new Error("Windows DNS returned invalid MongoDB SRV records.");
  }

  const parentDomain = srvHost.split(".").slice(1).join(".").toLowerCase();
  const hosts = srvRecords.map(({ NameTarget, Port }) => {
    const host = NameTarget.replace(/\.$/, "").toLowerCase();
    if (
      !/^[a-z0-9.-]+$/.test(host) ||
      !host.endsWith(`.${parentDomain}`) ||
      !Number.isInteger(Port) ||
      Port < 1 ||
      Port > 65535
    ) {
      throw new Error("Windows DNS returned an invalid MongoDB host.");
    }
    return `${host}:${Port}`;
  });

  const scheme = "mongodb+srv://";
  const rest = uri.slice(scheme.length);
  const authorityEnd = rest.search(/[/?#]/);
  const authority = authorityEnd < 0 ? rest : rest.slice(0, authorityEnd);
  const suffix = authorityEnd < 0 ? "" : rest.slice(authorityEnd);
  if (suffix.includes("#")) {
    throw new Error("MongoDB connection strings must not include a fragment.");
  }

  const separator = authority.lastIndexOf("@");
  const credentials = separator < 0 ? "" : authority.slice(0, separator + 1);
  const authorityHost = separator < 0 ? authority : authority.slice(separator + 1);
  if (authorityHost.replace(/\.$/, "").toLowerCase() !== srvHost.toLowerCase()) {
    throw new Error("Could not safely parse the MongoDB SRV connection string.");
  }

  const queryIndex = suffix.indexOf("?");
  const path = queryIndex < 0 ? suffix : suffix.slice(0, queryIndex);
  const query = new URLSearchParams(
    queryIndex < 0 ? "" : suffix.slice(queryIndex + 1),
  );
  if (txtRecords[0]) {
    const txtOptions = new URLSearchParams(txtRecords[0]);
    for (const [key, value] of txtOptions) {
      if (!["authSource", "replicaSet", "loadBalanced"].includes(key)) {
        throw new Error("Windows DNS returned unsupported MongoDB TXT options.");
      }
      if (!query.has(key)) {
        query.set(key, value);
      }
    }
  }
  if (!query.has("tls") && !query.has("ssl")) {
    query.set("tls", "true");
  }

  return `mongodb://${credentials}${hosts.join(",")}${path}?${query.toString()}`;
}

async function connectMongoClient(uri: string): Promise<MongoClient> {
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 8000 });
  try {
    return await client.connect();
  } catch (error) {
    if (
      process.platform !== "win32" ||
      !uri.startsWith("mongodb+srv://") ||
      !isSrvDnsError(error)
    ) {
      await client.close();
      throw error;
    }

    await client.close();
    const fallbackUri = await resolveWindowsSrvUri(uri);
    return new MongoClient(fallbackUri, {
      serverSelectionTimeoutMS: 8000,
    }).connect();
  }
}

export async function getDatabase(): Promise<Db> {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error("Missing MONGODB_URI environment variable.");
  }

  const clientPromise = global.mongoClientPromise ?? connectMongoClient(uri);

  if (process.env.NODE_ENV !== "production") {
    global.mongoClientPromise = clientPromise;
    void clientPromise.catch(() => {
      if (global.mongoClientPromise === clientPromise) {
        global.mongoClientPromise = undefined;
      }
    });
  }

  const client = await clientPromise;
  return client.db(databaseName);
}
