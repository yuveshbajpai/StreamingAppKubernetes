
const {
  BlobServiceClient,
  generateBlobSASQueryParameters,
  BlobSASPermissions,
  SASProtocol,
} = require('@azure/storage-blob');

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

const getUploadUrl = async (containerName, blobName) => {
  const userDelegationKey = await blobServiceClient.getUserDelegationKey(
    new Date(Date.now() - 5 * 60 * 1000),
    new Date(Date.now() + 60 * 60 * 1000)
  );

  const sasToken = generateBlobSASQueryParameters(
    {
      containerName,
      blobName,
      permissions: BlobSASPermissions.parse('cw'),
      startsOn: new Date(Date.now() - 5 * 60 * 1000),
      expiresOn: new Date(Date.now() + 60 * 60 * 1000),
      protocol: SASProtocol.Https,
    },
    userDelegationKey,
    accountName
  ).toString();

  const blobClient = getBlobClient(containerName, blobName);

  return `${blobClient.url}?${sasToken}`;
};

const buildPublicUrl = (key) => {
  if (!key) return null;

  if (/^https?:\/\//i.test(key)) return key;

  const base = process.env.STREAMING_PUBLIC_URL?.replace(/\/$/, '')
    || 'http://localhost:3002';

  return `${base}/api/streaming/thumbnails/${encodeURI(key)}`;
};

module.exports = {
  blobServiceClient,
  getContainerClient,
  getBlobClient,
  getUploadUrl,
  buildPublicUrl,
};
