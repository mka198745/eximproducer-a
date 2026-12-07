import fs from "fs/promises";
import path from "path";
import crypto from "crypto";

// Independent private file storage outside public/ (Section 28)
// storage/manufacturer/organizations/{organizationId}/{folder}/{filename}

const STORAGE_ROOT = path.resolve(process.cwd(), "storage", "manufacturer", "organizations");

export const ALLOWED_FOLDERS = new Set([
  "profile",
  "legal",
  "certificates",
  "factories",
  "audits",
  "products",
  "rfq",
  "quotations",
  "orders",
  "samples",
  "production",
  "quality",
  "packaging",
  "invoices",
]);

export const ALLOWED_MIME_TYPES = new Set([
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/webp",
  "text/plain",
  "text/csv",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
]);

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB

function sanitizeSegment(seg: string): string {
  return seg.replace(/[^a-zA-Z0-9._-]/g, "_").replace(/\.\.+/g, "_");
}

export async function savePrivateFile(params: {
  organizationId: string;
  folder: string;
  originalName: string;
  buffer: Buffer;
}): Promise<{ storagePath: string; sha256: string; sizeBytes: number; safeName: string }> {
  const safeOrg = sanitizeSegment(params.organizationId);
  const safeFolder = ALLOWED_FOLDERS.has(params.folder) ? params.folder : "legal";
  const ext = path.extname(params.originalName).toLowerCase().replace(/[^.a-z0-9]/g, "");
  const base = sanitizeSegment(path.basename(params.originalName, path.extname(params.originalName))).slice(0, 60);
  const unique = crypto.randomBytes(6).toString("hex");
  const safeName = `${Date.now()}-${unique}-${base || "belge"}${ext || ".bin"}`;

  const targetDir = path.join(STORAGE_ROOT, safeOrg, safeFolder);
  const resolvedDir = path.resolve(targetDir);
  if (!resolvedDir.startsWith(STORAGE_ROOT)) {
    throw new Error("Geçersiz depolama dizini.");
  }

  await fs.mkdir(resolvedDir, { recursive: true });
  const absPath = path.join(resolvedDir, safeName);
  await fs.writeFile(absPath, params.buffer);

  const sha256 = crypto.createHash("sha256").update(params.buffer).digest("hex");
  const relPath = path.posix.join("storage", "manufacturer", "organizations", safeOrg, safeFolder, safeName);

  return {
    storagePath: relPath,
    sha256,
    sizeBytes: params.buffer.byteLength,
    safeName,
  };
}

export async function readPrivateFile(storagePath: string, expectedOrgId: string): Promise<Buffer | null> {
  const safeOrg = sanitizeSegment(expectedOrgId);
  const prefix = `storage/manufacturer/organizations/${safeOrg}/`;
  const normalized = storagePath.replace(/\\/g, "/");
  if (!normalized.startsWith(prefix)) {
    return null; // Prevent cross-org file reads!
  }
  const relInsideOrg = normalized.slice(prefix.length);
  const segments = relInsideOrg.split("/").filter(Boolean);
  if (segments.length < 2 || segments.some((s) => s === "." || s === ".." || s.includes("\0"))) {
    return null; // Prevent path traversal!
  }
  const expectedPrefix = path.resolve(STORAGE_ROOT, safeOrg) + path.sep;
  const resolved = path.resolve(STORAGE_ROOT, safeOrg, ...segments);

  if (!resolved.startsWith(expectedPrefix)) {
    return null;
  }

  try {
    return await fs.readFile(/*turbopackIgnore: true*/ resolved);
  } catch {
    return null;
  }
}
