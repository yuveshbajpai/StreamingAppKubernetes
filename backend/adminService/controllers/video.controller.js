
const fs = require('fs');
const { Video } = require('../models/video.model');

const {
  getBlobClient,
  getUploadUrl,
  buildPublicUrl,
} = require('../util/s3');

const VIDEO_CONTAINER = process.env.AZURE_VIDEO_CONTAINER || 'videos';
const THUMBNAIL_CONTAINER = process.env.AZURE_THUMBNAIL_CONTAINER || 'thumbnails';

const formatVideo = (doc) => {
  if (!doc) return null;

  const video = typeof doc.toObject === 'function'
    ? doc.toObject({ versionKey: false })
    : { ...doc };

  if (video.thumbnailKey) {
    video.thumbnailUrl = buildPublicUrl(video.thumbnailKey);
  }

  return video;
};

const resolveThumbnailData = ({ thumbnailKey, thumbnailUrl }) => {
  if (thumbnailKey) {
    return {
      thumbnailKey,
      thumbnailUrl: buildPublicUrl(thumbnailKey),
    };
  }

  if (thumbnailUrl) {
    return { thumbnailUrl };
  }

  return {};
};

const listVideos = async (req, res, next) => {
  try {
    const videos = await Video.find().sort({ createdAt: -1 });

    res.json({
      success: true,
      videos: videos.map(formatVideo),
    });
  } catch (error) {
    next(error);
  }
};

const getUploadUrls = async (req, res, next) => {
  try {
    const { videoFileName, thumbnailFileName } = req.body;

    if (!videoFileName || !thumbnailFileName) {
      return res.status(400).json({
        success: false,
        message: 'Both video and thumbnail file names are required',
      });
    }

    const now = Date.now();
    const videoKey = `videos/${now}-${videoFileName}`;
    const thumbnailKey = `thumbnails/${now}-${thumbnailFileName}`;

    const [videoUploadUrl, thumbnailUploadUrl] = await Promise.all([
      getUploadUrl(VIDEO_CONTAINER, videoKey),
      getUploadUrl(THUMBNAIL_CONTAINER, thumbnailKey),
    ]);

    res.json({
      success: true,
      videoUploadUrl,
      thumbnailUploadUrl,
      videoKey,
      thumbnailKey,
    });
  } catch (error) {
    next(error);
  }
};

const getVideoUploadUrl = async (req, res, next) => {
  try {
    const { videoFileName } = req.body;

    if (!videoFileName) {
      return res.status(400).json({
        success: false,
        message: 'Video file name is required',
      });
    }

    const videoKey = `videos/${Date.now()}-${videoFileName}`;
    const videoUploadUrl = await getUploadUrl(VIDEO_CONTAINER, videoKey);

    res.json({
      success: true,
      videoUploadUrl,
      videoKey,
    });
  } catch (error) {
    next(error);
  }
};

const getThumbnailUploadUrl = async (req, res, next) => {
  try {
    const { thumbnailFileName } = req.body;

    if (!thumbnailFileName) {
      return res.status(400).json({
        success: false,
        message: 'Thumbnail file name is required',
      });
    }

    const thumbnailKey = `thumbnails/${Date.now()}-${thumbnailFileName}`;
    const thumbnailUploadUrl = await getUploadUrl(
      THUMBNAIL_CONTAINER,
      thumbnailKey
    );

    res.json({
      success: true,
      thumbnailUploadUrl,
      thumbnailKey,
    });
  } catch (error) {
    next(error);
  }
};

const uploadFile = async (req, res, next, containerName, prefix, keyName) => {
  try {
    const { file } = req;

    if (!file) {
      return res.status(400).json({
        success: false,
        message: `${prefix === 'videos' ? 'Video' : 'Thumbnail'} file is required`,
      });
    }

    const blobName = `${prefix}/${Date.now()}-${file.originalname}`;
    const blobClient = getBlobClient(containerName, blobName);

    await blobClient.uploadFile(file.path, {
      blobHTTPHeaders: {
        blobContentType: file.mimetype,
      },
    });

    await fs.promises.unlink(file.path);

    res.json({
      success: true,
      [keyName]: blobName,
    });
  } catch (error) {
    if (req.file?.path) {
      try {
        await fs.promises.unlink(req.file.path);
      } catch (cleanupError) {
        console.error('Failed to clean up upload file:', cleanupError);
      }
    }

    next(error);
  }
};

const uploadVideoFile = (req, res, next) =>
  uploadFile(req, res, next, VIDEO_CONTAINER, 'videos', 'videoKey');

const uploadThumbnailFile = (req, res, next) =>
  uploadFile(req, res, next, THUMBNAIL_CONTAINER, 'thumbnails', 'thumbnailKey');

const createVideo = async (req, res, next) => {
  try {
    const {
      s3Key,
      duration,
      thumbnailKey,
      thumbnailUrl,
      status,
      ...rest
    } = req.body;

    if (!s3Key) {
      return res.status(400).json({
        success: false,
        message: 's3Key is required',
      });
    }

    if (!duration) {
      return res.status(400).json({
        success: false,
        message: 'Video duration is required',
      });
    }

    if (!thumbnailKey && !thumbnailUrl) {
      return res.status(400).json({
        success: false,
        message: 'A thumbnail must be provided',
      });
    }

    const durationSeconds = Number(duration);

    if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) {
      return res.status(400).json({
        success: false,
        message: 'Duration must be a positive number',
      });
    }

    const thumbnailData = resolveThumbnailData({ thumbnailKey, thumbnailUrl });

    const video = await Video.create({
      ...rest,
      ...thumbnailData,
      s3Key,
      duration: durationSeconds,
      uploadedBy: req.user._id,
      status: status || 'ready',
    });

    res.status(201).json({
      success: true,
      video: formatVideo(video),
    });
  } catch (error) {
    next(error);
  }
};

const updateVideo = async (req, res, next) => {
  try {
    const { thumbnailKey, thumbnailUrl, ...rest } = req.body;

    const thumbnailData = resolveThumbnailData({ thumbnailKey, thumbnailUrl });

    const video = await Video.findByIdAndUpdate(
      req.params.id,
      { ...rest, ...thumbnailData, updatedAt: Date.now() },
      { new: true }
    );

    if (!video) {
      return res.status(404).json({
        success: false,
        message: 'Video not found',
      });
    }

    res.json({
      success: true,
      video: formatVideo(video),
    });
  } catch (error) {
    next(error);
  }
};

const deleteVideo = async (req, res, next) => {
  try {
    const video = await Video.findById(req.params.id);

    if (!video) {
      return res.status(404).json({
        success: false,
        message: 'Video not found',
      });
    }

    const videoBlob = getBlobClient(VIDEO_CONTAINER, video.s3Key);
    const operations = [
      videoBlob.deleteIfExists(),
    ];

    if (video.thumbnailKey) {
      const thumbnailBlob = getBlobClient(
        THUMBNAIL_CONTAINER,
        video.thumbnailKey
      );

      operations.push(thumbnailBlob.deleteIfExists());
    }

    await Promise.all(operations);
    await video.deleteOne();

    res.json({
      success: true,
      message: 'Video deleted successfully',
    });
  } catch (error) {
    next(error);
  }
};

const toggleFeatured = async (req, res, next) => {
  try {
    const { isFeatured } = req.body;

    const video = await Video.findByIdAndUpdate(
      req.params.id,
      { isFeatured, updatedAt: Date.now() },
      { new: true }
    );

    if (!video) {
      return res.status(404).json({
        success: false,
        message: 'Video not found',
      });
    }

    res.json({
      success: true,
      video: formatVideo(video),
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  listVideos,
  getUploadUrls,
  getVideoUploadUrl,
  getThumbnailUploadUrl,
  uploadVideoFile,
  uploadThumbnailFile,
  createVideo,
  updateVideo,
  deleteVideo,
  toggleFeatured,
};
