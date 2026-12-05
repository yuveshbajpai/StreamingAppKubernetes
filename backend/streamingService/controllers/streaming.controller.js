
const { Video } = require('../models/video.model');
const {
  getBlobClient,
  buildPublicUrl,
  buildStreamUrl,
} = require('../util/s3');

const CHUNK_SIZE = 10 ** 6; // 1 MB

const formatVideoResponse = (doc) => {
  if (!doc) {
    return null;
  }

  const video = typeof doc.toObject === 'function'
    ? doc.toObject({ versionKey: false })
    : { ...doc };

  video.thumbnailUrl = buildPublicUrl(
    video.thumbnailKey || video.thumbnailUrl
  );

  video.streamPath = `/api/streaming/stream/${video._id}`;
  video.streamUrl = buildStreamUrl(video._id);

  delete video.thumbnailKey;
  delete video.s3Key;

  return video;
};

// Stream video from Azure Blob Storage using HTTP Range requests
const streamVideo = async (req, res) => {
  try {
    const { videoId } = req.params;
    const range = req.headers.range;

    if (!videoId) {
      return res.status(400).json({
        success: false,
        message: 'Video ID is required',
      });
    }

    if (!range) {
      return res.status(400).send('Requires Range header');
    }

    const video = await Video.findById(videoId).select('s3Key status');

    if (!video || video.status !== 'ready') {
      return res.status(404).json({
        success: false,
        message: 'Video not found or not ready',
      });
    }

    const blobName = video.s3Key;
    const containerName = process.env.AZURE_VIDEO_CONTAINER || 'videos';

    if (!blobName) {
      return res.status(404).send('Video file not found');
    }

    const blobClient = getBlobClient(containerName, blobName);
    const properties = await blobClient.getProperties();
    const videoSize = properties.contentLength;

    if (!Number.isFinite(videoSize)) {
      return res.status(404).send('Video size unavailable');
    }

    const match = /^bytes=(\d+)-(\d*)$/.exec(range);

    if (!match) {
      return res.status(416).send('Requested range not satisfiable');
    }

    const start = Number(match[1]);
    const requestedEnd = match[2] ? Number(match[2]) : null;

    if (!Number.isSafeInteger(start) || start >= videoSize) {
      return res.status(416).send('Requested range not satisfiable');
    }

    const end = Math.min(
      requestedEnd ?? start + CHUNK_SIZE - 1,
      videoSize - 1
    );

    if (!Number.isSafeInteger(end) || end < start) {
      return res.status(416).send('Requested range not satisfiable');
    }

    const contentLength = end - start + 1;

    res.writeHead(206, {
      'Content-Range': `bytes ${start}-${end}/${videoSize}`,
      'Accept-Ranges': 'bytes',
      'Content-Length': contentLength,
      'Content-Type': properties.contentType || 'video/mp4',
    });

    const downloadResponse = await blobClient.download(
      start,
      contentLength
    );

    if (downloadResponse.readableStreamBody) {
      downloadResponse.readableStreamBody.on('error', (error) => {
        console.error('Azure video stream error:', error.message);
        res.destroy(error);
      });

      downloadResponse.readableStreamBody.pipe(res);
    } else {
      res.end();
    }
  } catch (error) {
    console.error('Error streaming video:', error.message);

    if (!res.headersSent) {
      res.status(500).json({
        success: false,
        message: 'Error streaming video',
      });
    } else {
      res.destroy(error);
    }
  }
};

// Get videos by genre or search
const getVideosByGenre = async (req, res) => {
  try {
    const filters = { status: 'ready' };
    const { genre, search } = req.query;

    if (genre) {
      filters.genre = genre;
    }

    if (search) {
      filters.$or = [
        { title: { $regex: search, $options: 'i' } },
        { description: { $regex: search, $options: 'i' } },
      ];
    }

    const videos = await Video.find(filters)
      .select(
        'title description thumbnailUrl thumbnailKey genre releaseYear rating duration isFeatured createdAt'
      )
      .sort('-createdAt');

    res.json({
      success: true,
      videos: videos.map(formatVideoResponse),
    });
  } catch (error) {
    console.error('Error fetching videos:', error);

    res.status(500).json({
      success: false,
      message: 'Error fetching videos',
    });
  }
};

// Get featured videos
const getFeaturedVideos = async (req, res) => {
  try {
    const videos = await Video.find({
      isFeatured: true,
      status: 'ready',
    })
      .select(
        'title description thumbnailUrl thumbnailKey genre releaseYear rating duration createdAt'
      )
      .sort('-createdAt')
      .limit(1);

    res.json({
      success: true,
      videos: videos.map(formatVideoResponse),
    });
  } catch (error) {
    console.error('Error fetching featured videos:', error);

    res.status(500).json({
      success: false,
      message: 'Error fetching featured videos',
    });
  }
};

// Get individual video details
const getVideoDetails = async (req, res) => {
  try {
    const { videoId } = req.params;

    const video = await Video.findById(videoId).select('-__v');

    if (!video) {
      return res.status(404).json({
        success: false,
        message: 'Video not found',
      });
    }

    res.json({
      success: true,
      video: formatVideoResponse(video),
    });
  } catch (error) {
    console.error('Error fetching video details:', error);

    res.status(500).json({
      success: false,
      message: 'Error fetching video details',
    });
  }
};

// Get thumbnail from Azure Blob Storage
const getThumbnail = async (req, res) => {
  try {
    const rawKey = req.params[0];
    const key = rawKey ? decodeURI(rawKey) : null;

    if (!key) {
      return res.status(400).json({
        success: false,
        message: 'Thumbnail key is required',
      });
    }

    const containerName =
      process.env.AZURE_THUMBNAIL_CONTAINER || 'thumbnails';

    const blobClient = getBlobClient(containerName, key);
    const properties = await blobClient.getProperties();

    const downloadResponse = await blobClient.download();

    res.setHeader(
      'Content-Type',
      properties.contentType || 'image/jpeg'
    );

    if (properties.contentLength !== undefined) {
      res.setHeader(
        'Content-Length',
        properties.contentLength.toString()
      );
    }

    if (downloadResponse.readableStreamBody) {
      downloadResponse.readableStreamBody.on('error', (error) => {
        console.error('Azure thumbnail stream error:', error.message);
        res.destroy(error);
      });

      downloadResponse.readableStreamBody.pipe(res);
    } else {
      res.end();
    }
  } catch (error) {
    console.error('Error fetching thumbnail:', error.message);

    if (!res.headersSent) {
      res.status(404).json({
        success: false,
        message: 'Thumbnail not found',
      });
    } else {
      res.destroy(error);
    }
  }
};

module.exports = {
  streamVideo,
  getVideosByGenre,
  getFeaturedVideos,
  getVideoDetails,
  getThumbnail,
};
