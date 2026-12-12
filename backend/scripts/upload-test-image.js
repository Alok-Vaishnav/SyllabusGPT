import { randomUUID } from "node:crypto";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import dotenv from "dotenv";
import { createAzureBlobService } from "../src/services/azureBlobService.js";

dotenv.config({ path: path.resolve(process.cwd(), ".env") });

const ACCOUNT_NAME = "syllabusgptstorage";
const CONTAINER_NAME = "syllabus-pdfs";
const SAS_LIFETIME_SECONDS = 15 * 60;
const DEFAULT_MAX_FILE_SIZE_MB = 10;

const supportedImages = new Map([
  [".png", { mimeType: "image/png", signature: (buffer) => buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) }],
  [".jpg", { mimeType: "image/jpeg", signature: (buffer) => buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff }],
  [".jpeg", { mimeType: "image/jpeg", signature: (buffer) => buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff }],
  [".webp", { mimeType: "image/webp", signature: (buffer) => buffer.subarray(0, 4).toString("ascii") === "RIFF" && buffer.subarray(8, 12).toString("ascii") === "WEBP" }],
]);

function getAccountName(connectionString) {
  for (const part of connectionString.split(";")) {
    const separator = part.indexOf("=");
    if (separator > 0 && part.slice(0, separator).trim().toLowerCase() === "accountname") {
      return part.slice(separator + 1).trim();
    }
  }
  return "";
}

function createStorageConfig() {
  const connectionString = process.env.AZURE_STORAGE_CONNECTION_STRING?.trim() ?? "";
  const accountName = connectionString
    ? getAccountName(connectionString)
    : process.env.AZURE_STORAGE_ACCOUNT_NAME?.trim() ?? "";
  const accountKey = process.env.AZURE_STORAGE_ACCOUNT_KEY?.trim() ?? "";

  if (accountName !== ACCOUNT_NAME) {
    throw new Error("backend/.env must configure the syllabusgptstorage account.");
  }
  if (connectionString && !getAccountName(connectionString)) {
    throw new Error("Use an Azure account connection string containing AccountName and AccountKey.");
  }
  if (!connectionString && !accountKey) {
    throw new Error("Set Azure credentials in backend/.env before running this test.");
  }
  if (connectionString && accountKey) {
    throw new Error("Use either AZURE_STORAGE_CONNECTION_STRING or the account name and key, not both.");
  }

  const sizeLimit = Number(process.env.AZURE_IMAGE_TEST_MAX_FILE_SIZE_MB || DEFAULT_MAX_FILE_SIZE_MB);
  if (!Number.isFinite(sizeLimit) || sizeLimit <= 0) {
    throw new Error("AZURE_IMAGE_TEST_MAX_FILE_SIZE_MB must be a positive number.");
  }

  return {
    azureStorageConnectionString: connectionString,
    azureStorageAccountName: accountName,
    azureStorageAccountKey: connectionString ? getAccountKey(connectionString) : accountKey,
    azureStorageContainerName: CONTAINER_NAME,
    downloadUrlTtlSeconds: SAS_LIFETIME_SECONDS,
    maxFileSizeBytes: Math.floor(sizeLimit * 1024 * 1024),
  };
}

function getAccountKey(connectionString) {
  for (const part of connectionString.split(";")) {
    const separator = part.indexOf("=");
    if (separator > 0 && part.slice(0, separator).trim().toLowerCase() === "accountkey") {
      return part.slice(separator + 1).trim();
    }
  }
  throw new Error("The Azure connection string must include an account key to sign the temporary URL.");
}

function safeAzureError(error) {
  const status = Number.isInteger(error?.statusCode) ? `HTTP ${error.statusCode}` : "";
  const code = typeof error?.code === "string" && /^[A-Za-z0-9_-]{1,60}$/.test(error.code)
    ? error.code
    : "";
  return [status, code].filter(Boolean).join(" · ") || "Azure request failed";
}

async function main() {
  const filePath = process.argv[2];
  if (!filePath) {
    throw new Error('Provide an image path: npm run test:azure-image -- "C:\\path\\to\\image.png"');
  }

  const absolutePath = path.resolve(process.cwd(), filePath);
  const fileInfo = await stat(absolutePath);
  if (!fileInfo.isFile()) throw new Error("The supplied path is not a file.");

  const extension = path.extname(absolutePath).toLowerCase();
  const image = supportedImages.get(extension);
  if (!image) throw new Error("Only PNG, JPG, JPEG, and WebP files are accepted.");

  const body = await readFile(absolutePath);
  if (!image.signature(body)) {
    throw new Error("The file extension does not match a valid image file.");
  }

  const fileName = path.basename(absolutePath);
  const blobName = `test-images/${randomUUID()}${extension}`;
  let config;
  let storage;
  let uploaded = false;

  console.log("Starting Azure image upload...\n");
  console.log(`File: ${fileName}`);

  try {
    config = createStorageConfig();
  } catch (error) {
    const detail = Number.isInteger(error?.statusCode) || error?.code
      ? safeAzureError(error)
      : error instanceof Error ? error.message : "Azure connection check failed";
    console.error(`Azure cloud connection: Not connected (${detail}).`);
    throw new Error("Could not connect to the configured private Azure container. Check credentials, network access, and container settings.");
  }
  if (fileInfo.size === 0 || fileInfo.size > config.maxFileSizeBytes) {
    throw new Error(`Image must be non-empty and no larger than ${process.env.AZURE_IMAGE_TEST_MAX_FILE_SIZE_MB || DEFAULT_MAX_FILE_SIZE_MB} MB.`);
  }
  storage = createAzureBlobService(config);

  console.log("Checking Azure cloud connection...");
  try {
    await storage.verifyPrivateContainer();
    console.log("Azure cloud connection: Connected\n");
  } catch (error) {
    console.error(`Azure cloud connection: Not connected (${safeAzureError(error)}).`);
    throw new Error("Could not connect to the configured private Azure container. Check credentials, network access, and container settings.");
  }

  try {
    console.log("Uploading to Azure...");
    await storage.upload({
      blobName,
      body,
      contentType: image.mimeType,
      metadata: { purpose: "image-upload-test" },
    });
    uploaded = true;

    if (!await storage.exists(blobName)) {
      throw new Error("Azure upload returned, but the Blob could not be verified.");
    }

    const url = storage.createSasUrl({
      blobName,
      fileName,
      disposition: "inline",
      contentType: image.mimeType,
      expiresInSeconds: SAS_LIFETIME_SECONDS,
    });

    console.log("\nUpload successful!\n");
    console.log(`Storage Account: ${ACCOUNT_NAME}`);
    console.log(`Container: ${CONTAINER_NAME}`);
    console.log(`Blob Name: ${blobName}`);
    console.log("\nTemporary Image URL:");
    console.log(url);
    console.log("\nExpires in: 15 minutes");
  } catch (error) {
    if (uploaded) {
      try {
        await storage.remove(blobName);
      } catch (cleanupError) {
        console.error(`Could not clean up the test Blob after verification failed (${safeAzureError(cleanupError)}).`);
      }
    }
    throw new Error(`Azure image upload test failed (${safeAzureError(error)}). Check account access and container configuration.`);
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : "Azure image upload test failed.");
  process.exitCode = 1;
});
