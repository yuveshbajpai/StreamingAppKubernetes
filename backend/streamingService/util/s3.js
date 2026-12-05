
const { BlobServiceClient } = require('@azure/storage-blob');
const { DefaultAzureCredential } = require('@azure/identity');

const accountName = process.env.AZURE_STORAGE_ACCOUNT_NAME;

if (!accountName) {
  throw new Error('AZURE_STORAGE_ACCOUNT_NAME is not configured');
}

const credential = new DefaultAzureCredential();

const blobServiceClient = new BlobServiceClient(
  `https://${accountName}.blob.core.windows.net`,
  credential
);

const getContainerClient = (containerName) =>
  blobServiceClient.getContainerClient(containerName);

const getBlobClient = (containerName, blobName) =>
  getContainerClient(containerName).getBlobClient(blobName);

const buildPublicUrl = (key) => {
  if (!key) return null;

  if (/^https?:\/\//i.test(key)) {
    return key;
  }

  const base = process.env.STREAMING_PUBLIC_URL?.replace(/\/$/, '') || 'http://localhost:3002';
  return `${base}/api/streaming/thumbnails/${encodeURI(key)}`;
};

const buildStreamUrl = (videoId) => {
  const base = process.env.STREAMING_PUBLIC_URL?.replace(/\/$/, '');
  const path = `/api/streaming/stream/${videoId}`;

  return base ? `${base}${path}` : path;
};

module.exports = {
  blobServiceClient,
  getContainerClient,
  getBlobClient,
  buildPublicUrl,
  buildStreamUrl,
};
