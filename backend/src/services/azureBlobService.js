import {
  BlobServiceClient,
  BlobSASPermissions,
  SASProtocol,
  StorageSharedKeyCredential,
  generateBlobSASQueryParameters,
} from "@azure/storage-blob";

export function createAzureBlobService(config) {
  const serviceClient = config.azureStorageConnectionString
    ? BlobServiceClient.fromConnectionString(config.azureStorageConnectionString)
    : new BlobServiceClient(
        `https://${config.azureStorageAccountName}.blob.core.windows.net`,
        new StorageSharedKeyCredential(
          config.azureStorageAccountName,
          config.azureStorageAccountKey,
        ),
      );
  const containerClient = serviceClient.getContainerClient(config.azureStorageContainerName);
  const sasCredential = new StorageSharedKeyCredential(
    config.azureStorageAccountName,
    config.azureStorageAccountKey,
  );

  return {
    async ensurePrivateContainer() {
      await containerClient.createIfNotExists();
      await this.verifyPrivateContainer();
    },

    async verifyPrivateContainer() {
      const properties = await containerClient.getProperties();
      if (properties.blobPublicAccess) {
        throw new Error("Azure document container must not allow public access.");
      }
    },

    async upload({ blobName, body, contentType, metadata }) {
      const blockBlobClient = containerClient.getBlockBlobClient(blobName);
      await blockBlobClient.uploadData(body, {
        blobHTTPHeaders: { blobContentType: contentType },
        ...(metadata ? { metadata } : {}),
      });
    },

    async remove(blobName) {
      const blobClient = containerClient.getBlobClient(blobName);
      await blobClient.deleteIfExists();
    },

    async exists(blobName) {
      return containerClient.getBlobClient(blobName).exists();
    },

    async listBlobNames(prefix) {
      const blobNames = [];
      for await (const blob of containerClient.listBlobsFlat({ prefix })) {
        blobNames.push(blob.name);
      }
      return blobNames;
    },

    async download(blobName) {
      const blobClient = containerClient.getBlobClient(blobName);
      const downloadResponse = await blobClient.download();
      const buffer = await streamToBuffer(downloadResponse.readableStreamBody);
      return buffer;
    },

    createSasUrl({
      blobName,
      fileName,
      disposition,
      contentType = "application/pdf",
      expiresInSeconds = config.downloadUrlTtlSeconds,
    }) {
      const blobClient = containerClient.getBlobClient(blobName);
      const now = new Date();
      const expiresOn = new Date(now.getTime() + expiresInSeconds * 1000);
      const safeName = fileName.replace(/[\r\n"\\]/g, "_");
      const sasToken = generateBlobSASQueryParameters(
        {
          containerName: config.azureStorageContainerName,
          blobName,
          permissions: BlobSASPermissions.parse("r"),
          protocol: SASProtocol.Https,
          startsOn: new Date(now.getTime() - 60 * 1000),
          expiresOn,
          contentDisposition: `${disposition}; filename="${safeName}"`,
          contentType,
        },
        sasCredential,
      ).toString();

      return `${blobClient.url}?${sasToken}`;
    },
  };
}

async function streamToBuffer(readableStream) {
  const chunks = [];
  for await (const chunk of readableStream) {
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
