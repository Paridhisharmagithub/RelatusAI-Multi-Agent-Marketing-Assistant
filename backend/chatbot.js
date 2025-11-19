const express = require('express');
const multer = require('multer');
const cors = require('cors');
const fs = require('fs');
const path = require('path');
const axios = require('axios');
const mongoose = require('mongoose');
const cron = require('node-cron');
require('dotenv').config();
const PDFDocument = require('pdfkit');
const { google } = require('googleapis');

const ffmpeg = require('fluent-ffmpeg');
const { handle: handleStrategy } = require('./strategyAgent');
const { handle: handleCopywriting } = require('./copyAgent');
const { handle: handleImage } = require('./imageAgent');
const { handle: handleMarketResearch } = require('./marketResearchAgent');
const { handle: handleMediaPlanning } = require('./mediaPlanningAgent');
const { regenerateImageWithFeedback } = require('./imageAgent');

const app = express();
const PORT = 3005;

app.use(cors());
app.use(express.json());

const upload = multer({
  dest: 'uploads/',
  limits: {
    fileSize: 10 * 1024 * 1024
  },
  fileFilter: (req, file, cb) => {
    const allowedTypes = [
      'application/pdf',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'image/jpeg',
      'image/png',
      'image/gif',
      'image/webp'
    ];
    
    if (allowedTypes.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Unsupported file type'), false);
    }
  }
});

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/chatbot';

mongoose.connect(MONGODB_URI, {
  useNewUrlParser: true,
  useUnifiedTopology: true,
})
.then(() => {
  console.log('Connected to MongoDB');
})
.catch((error) => {
  console.error('MongoDB connection error:', error);
});

const MessageSchema = new mongoose.Schema({
  messageId: { type: String, required: true },
  type: { type: String, enum: ['user', 'bot', 'agent'], required: true },
  content: { type: String, required: true },
  timestamp: { type: Date, default: Date.now },
  agentType: { type: String },
  file: {
    name: String,
    type: String,
    size: Number
  },
  imageData: {
    path: String,
    mimeType: String
  },
  isEdited: { type: Boolean, default: false },
  editHistory: [{
    content: String,
    timestamp: Date
  }],
  requiresFeedback: { type: Boolean, default: false },
  feedbackStep: { type: String },
  feedbackReceived: { type: Boolean, default: false },
  feedbackData: { type: mongoose.Schema.Types.Mixed }
});

const ShortTermMemorySchema = new mongoose.Schema({
  key: { type: String, required: true },
  value: { type: mongoose.Schema.Types.Mixed },
  timestamp: { type: Date, default: Date.now },
  expiresAt: { type: Date }
});

const ChatSessionSchema = new mongoose.Schema({
  sessionId: { type: String, required: true, unique: true },
  userId: { type: String, default: 'anonymous' },
  title: { type: String, default: 'New Chat' },
  messages: [MessageSchema],
  shortTermMemory: [ShortTermMemorySchema],
  campaignStrategy: { type: mongoose.Schema.Types.Mixed },
  campaignContent: { type: mongoose.Schema.Types.Mixed },
  visualConcept: { type: mongoose.Schema.Types.Mixed },
  marketResearch: { type: mongoose.Schema.Types.Mixed },
  mediaPlan: { type: mongoose.Schema.Types.Mixed },
  currentWorkflowStep: { type: String, default: null },
  pendingFeedbackStep: { type: String, default: null },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now },
  isActive: { type: Boolean, default: true }
});

ChatSessionSchema.pre('save', function(next) {
  this.updatedAt = new Date();
  next();
});

const ChatSession = mongoose.model('ChatSession', ChatSessionSchema);

const GEMINI_API_KEY = process.env.GEMINI_API_KEY;

const uploadsDir = 'uploads';
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir);
}

const generatedImagesDir = path.join(__dirname, 'generated_images');

if (!fs.existsSync(generatedImagesDir)) {
  fs.mkdirSync(generatedImagesDir);
}
const ScheduledPostSchema = new mongoose.Schema({
  sessionId: { type: String, required: true },
  scheduledFor: { type: Date, required: true },
  status: { 
    type: String, 
    enum: ['pending', 'processing', 'completed', 'failed', 'cancelled'],
    default: 'pending'
  },
  videoId: { type: String },
  videoUrl: { type: String },
  error: { type: String },
  createdAt: { type: Date, default: Date.now },
  executedAt: { type: Date },
  retryCount: { type: Number, default: 0 },
  maxRetries: { type: Number, default: 3 }
});

const ScheduledPost = mongoose.model('ScheduledPost', ScheduledPostSchema);
async function postToYouTubeHelper(sessionId) {
  console.log(`\n🎬 Starting YouTube post for session: ${sessionId}`);
  
  const session = await ChatSession.findOne({ sessionId });
  if (!session) {
    throw new Error('Session not found');
  }

  const copy = session.campaignContent?.content || 'Campaign Post';
  const hashtags = session.campaignContent?.hashtags || [];
  
  let imagePath = null;
  let fullImagePath = null;
  
  // METHOD 1: Check messages for imageData
  console.log('🔍 Method 1: Checking messages for imageData...');
  const messagesWithImages = session.messages.filter(m => m.imageData?.path);
  if (messagesWithImages.length > 0) {
    const lastMessage = messagesWithImages[messagesWithImages.length - 1];
    imagePath = lastMessage.imageData.path;
    console.log('✓ Found image in messages:', imagePath);
    
    // Extract filename and build full path
    const filename = imagePath.split('/').pop()?.split('\\').pop();
    fullImagePath = path.join(generatedImagesDir, filename);
    console.log('📁 Full image path:', fullImagePath);
    console.log('📁 File exists?', fs.existsSync(fullImagePath));
  }
  
  // METHOD 2: Search generated_images folder directly
  if (!fullImagePath || !fs.existsSync(fullImagePath)) {
    console.log('🔍 Method 2: Searching generated_images folder...');
    
    if (fs.existsSync(generatedImagesDir)) {
      const files = fs.readdirSync(generatedImagesDir)
        .filter(f => {
          const isImage = (f.endsWith('.png') || f.endsWith('.jpg') || f.endsWith('.jpeg'));
          const isNotVideo = !f.startsWith('video_');
          return isImage && isNotVideo;
        })
        .sort((a, b) => {
          const aStat = fs.statSync(path.join(generatedImagesDir, a));
          const bStat = fs.statSync(path.join(generatedImagesDir, b));
          return bStat.mtime.getTime() - aStat.mtime.getTime(); // Most recent first
        });
      
      console.log('📸 Found images:', files);
      
      if (files.length > 0) {
        fullImagePath = path.join(generatedImagesDir, files[0]);
        console.log('✓ Using most recent image:', files[0]);
        console.log('📁 Full path:', fullImagePath);
        console.log('📁 File exists?', fs.existsSync(fullImagePath));
      }
    } else {
      console.error('❌ Generated images directory does not exist:', generatedImagesDir);
    }
  }
  
  // METHOD 3: Check if visualConcept has image info
  if (!fullImagePath || !fs.existsSync(fullImagePath)) {
    console.log('🔍 Method 3: Checking visualConcept...');
    if (session.visualConcept && session.visualConcept.imagePath) {
      const filename = session.visualConcept.imagePath.split('/').pop()?.split('\\').pop();
      fullImagePath = path.join(generatedImagesDir, filename);
      console.log('✓ Found in visualConcept:', filename);
      console.log('📁 Full path:', fullImagePath);
      console.log('📁 File exists?', fs.existsSync(fullImagePath));
    }
  }
  
  // Final check
  if (!fullImagePath || !fs.existsSync(fullImagePath)) {
    // List all files in directory for debugging
    console.error('❌ No valid image found!');
    console.error('📁 Checked directory:', generatedImagesDir);
    
    if (fs.existsSync(generatedImagesDir)) {
      const allFiles = fs.readdirSync(generatedImagesDir);
      console.error('📂 Files in directory:', allFiles);
    }
    
    throw new Error(`No image found for campaign. Session: ${sessionId}`);
  }
  
  console.log('✅ Final image path:', fullImagePath);
  
  // Create video from image
  const videoFilename = `video_${Date.now()}.mp4`;
  const videoPath = path.join(generatedImagesDir, videoFilename);
  
  console.log('🎥 Creating video:', videoFilename);
  
  await new Promise((resolve, reject) => {
    ffmpeg(fullImagePath)
      .inputOptions(['-loop 1', '-t 2'])
      .outputOptions([
        '-c:v libx264',
        '-pix_fmt yuv420p',
        '-vf scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2',
        '-r 30'
      ])
      .output(videoPath)
      .on('start', (cmd) => {
        console.log('🎬 FFmpeg started:', cmd);
      })
      .on('progress', (progress) => {
        if (progress.percent) {
          console.log('📹 Processing:', Math.floor(progress.percent) + '%');
        }
      })
      .on('end', () => {
        console.log('✅ Video created successfully');
        resolve();
      })
      .on('error', (err) => {
        console.error('❌ FFmpeg error:', err);
        reject(err);
      })
      .run();
  });

  // Check if video was created
  if (!fs.existsSync(videoPath)) {
    throw new Error('Video file was not created');
  }
  
  console.log('✅ Video file size:', fs.statSync(videoPath).size, 'bytes');

  // Load OAuth credentials
  const credentialsPath = path.join(__dirname, 'oauth-credentials.json');
  if (!fs.existsSync(credentialsPath)) {
    if (fs.existsSync(videoPath)) fs.unlinkSync(videoPath);
    throw new Error('OAuth credentials not found');
  }

  const credentials = JSON.parse(fs.readFileSync(credentialsPath, 'utf8'));
  
  const oauth2Client = new google.auth.OAuth2(
    credentials.client_id,
    credentials.client_secret,
    credentials.redirect_uris?.[0] || 'http://localhost'
  );
  
  oauth2Client.setCredentials({
    access_token: credentials.access_token,
    refresh_token: credentials.refresh_token,
    token_type: credentials.token_type,
    expiry_date: credentials.expiry_date
  });

  const youtube = google.youtube({ version: 'v3', auth: oauth2Client });
  const title = `${session.title || 'Campaign'} - ${new Date().toLocaleDateString()}`;
  const description = `${copy}\n\n${hashtags.join(' ')}`;

  console.log('📤 Uploading to YouTube...');
  console.log('📝 Title:', title);
  console.log('📝 Description length:', description.length);

  const videoUpload = await youtube.videos.insert({
    part: ['snippet', 'status'],
    requestBody: {
      snippet: {
        title: title.substring(0, 100),
        description: description.substring(0, 5000),
        tags: hashtags.slice(0, 15).map(h => h.replace('#', '').substring(0, 30)),
        categoryId: '22',
        defaultLanguage: 'en',
        defaultAudioLanguage: 'en'
      },
      status: {
        privacyStatus: 'unlisted',
        selfDeclaredMadeForKids: false
      }
    },
    media: {
      body: fs.createReadStream(videoPath)
    }
  });

  console.log('✅ YouTube upload complete!');
  console.log('🎥 Video ID:', videoUpload.data.id);
  console.log('🔗 Video URL:', `https://www.youtube.com/watch?v=${videoUpload.data.id}`);

  // Clean up video file
  try {
    fs.unlinkSync(videoPath);
    console.log('🧹 Cleaned up temporary video file');
  } catch (cleanupErr) {
    console.error('⚠️ Error cleaning up video file:', cleanupErr);
  }

  return {
    videoId: videoUpload.data.id,
    videoUrl: `https://www.youtube.com/watch?v=${videoUpload.data.id}`,
    videoTitle: title
  };
}
cron.schedule('* * * * *', async () => {
  try {
    const now = new Date();
    
    // Find posts scheduled for now or earlier that are still pending
    const pendingPosts = await ScheduledPost.find({
      scheduledFor: { $lte: now },
      status: 'pending'
    }).limit(5);

    if (pendingPosts.length > 0) {
      console.log(`📅 Processing ${pendingPosts.length} scheduled posts...`);
    }

    for (const post of pendingPosts) {
      try {
        console.log(`▶️ Executing scheduled post for session: ${post.sessionId}`);
        
        // Update status to processing
        post.status = 'processing';
        await post.save();

        // Execute the post using existing helper function
        const result = await postToYouTubeHelper(post.sessionId);

        // Update with success
        post.status = 'completed';
        post.videoId = result.videoId;
        post.videoUrl = result.videoUrl;
        post.executedAt = new Date();
        await post.save();

        console.log(`✅ Scheduled post completed: ${result.videoUrl}`);

      } catch (error) {
        console.error(`❌ Error executing scheduled post ${post._id}:`, error);
        
        // Handle retry logic
        if (post.retryCount < post.maxRetries) {
          post.retryCount += 1;
          post.status = 'pending';
          post.scheduledFor = new Date(Date.now() + 5 * 60 * 1000); // Retry in 5 minutes
          console.log(`🔄 Retry ${post.retryCount}/${post.maxRetries} scheduled in 5 minutes`);
        } else {
          post.status = 'failed';
          post.error = error.message;
          post.executedAt = new Date();
        }
        
        await post.save();
      }
    }
  } catch (error) {
    console.error('Error in scheduled posts cron job:', error);
  }
});

// ==========================================
// ADD THESE NEW ENDPOINTS (after /api/campaign/post, around line 550)
// ==========================================

// Schedule a YouTube post
// Schedule a YouTube post
app.post('/api/campaign/schedule', async (req, res) => {
  try {
    const { sessionId, scheduledFor } = req.body;
    
    if (!sessionId || !scheduledFor) {
      return res.status(400).json({ 
        error: 'Missing required parameters',
        required: ['sessionId', 'scheduledFor (ISO 8601 date string)']
      });
    }

    const scheduledDate = new Date(scheduledFor);
    const now = new Date();

    // Validate date is in the future
    if (scheduledDate <= now) {
      return res.status(400).json({ 
        error: 'Scheduled time must be in the future',
        hint: 'Use ISO 8601 format: 2025-10-15T14:30:00Z'
      });
    }

    // Validate session exists
    const session = await ChatSession.findOne({ sessionId });
    if (!session) {
      return res.status(404).json({ error: 'Session not found' });
    }

    // UPDATED: Validate that campaign has an image - Check filesystem instead of DB
    console.log('🔍 Checking for images in:', generatedImagesDir);
    
    let hasImage = false;
    
    // Check if directory exists
    if (fs.existsSync(generatedImagesDir)) {
      const imageFiles = fs.readdirSync(generatedImagesDir)
        .filter(f => {
          const isImage = (f.endsWith('.png') || f.endsWith('.jpg') || f.endsWith('.jpeg'));
          const isNotVideo = !f.startsWith('video_');
          return isImage && isNotVideo;
        });
      
      console.log('📸 Found image files:', imageFiles);
      
      if (imageFiles.length > 0) {
        hasImage = true;
        console.log('✅ Images available for scheduling');
      }
    }
    
    // Alternative: Also check if session has image reference
    const messagesWithImages = session.messages.filter(m => m.imageData?.path);
    if (messagesWithImages.length > 0) {
      console.log('✅ Session has image references in messages');
      hasImage = true;
    }
    
    if (!hasImage) {
      console.error('❌ No images found for campaign');
      return res.status(400).json({ 
        error: 'No image found for campaign',
        hint: 'Complete image generation before scheduling. Check that images exist in generated_images folder.',
        debug: {
          generatedImagesDir,
          dirExists: fs.existsSync(generatedImagesDir),
          messageImagesCount: messagesWithImages.length
        }
      });
    }

    // Check if there's already a pending post for this session
    const existingPost = await ScheduledPost.findOne({
      sessionId,
      status: 'pending'
    });

    if (existingPost) {
      return res.status(400).json({ 
        error: 'There is already a pending scheduled post for this session',
        hint: 'Cancel the existing scheduled post first'
      });
    }

    // Create the scheduled post
    const scheduledPost = new ScheduledPost({
      sessionId,
      scheduledFor: scheduledDate
    });

    await scheduledPost.save();

    console.log(`✅ Post scheduled for ${scheduledDate.toISOString()}`);
    
    res.json({
      success: true,
      scheduledPostId: scheduledPost._id,
      scheduledFor: scheduledDate,
      message: `Post scheduled for ${scheduledDate.toLocaleString()}`
    });

  } catch (error) {
    console.error('Error scheduling post:', error);
    res.status(500).json({ 
      error: 'Failed to schedule post', 
      details: error.message 
    });
  }
});
// Get scheduled posts for a session
app.get('/api/campaign/scheduled/:sessionId', async (req, res) => {
  try {
    const { sessionId } = req.params;
    
    const scheduledPosts = await ScheduledPost.find({ sessionId })
      .sort({ scheduledFor: -1 })
      .limit(20);

    res.json({
      success: true,
      scheduledPosts: scheduledPosts.map(post => ({
        id: post._id,
        sessionId: post.sessionId,
        scheduledFor: post.scheduledFor,
        status: post.status,
        videoId: post.videoId,
        videoUrl: post.videoUrl,
        createdAt: post.createdAt,
        executedAt: post.executedAt,
        retryCount: post.retryCount,
        error: post.error
      }))
    });

  } catch (error) {
    console.error('Error fetching scheduled posts:', error);
    res.status(500).json({ 
      error: 'Failed to fetch scheduled posts', 
      details: error.message 
    });
  }
});

// Get all upcoming scheduled posts
app.get('/api/campaign/scheduled', async (req, res) => {
  try {
    const now = new Date();
    const sevenDaysFromNow = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

    const upcomingPosts = await ScheduledPost.find({
      scheduledFor: { $gte: now, $lte: sevenDaysFromNow },
      status: 'pending'
    }).sort({ scheduledFor: 1 });

    res.json({
      success: true,
      count: upcomingPosts.length,
      posts: upcomingPosts.map(post => ({
        id: post._id,
        sessionId: post.sessionId,
        scheduledFor: post.scheduledFor,
        status: post.status,
        createdAt: post.createdAt
      }))
    });

  } catch (error) {
    console.error('Error fetching upcoming posts:', error);
    res.status(500).json({ 
      error: 'Failed to fetch upcoming posts', 
      details: error.message 
    });
  }
});

// Cancel a scheduled post
app.delete('/api/campaign/scheduled/:scheduledPostId', async (req, res) => {
  try {
    const { scheduledPostId } = req.params;
    
    const post = await ScheduledPost.findById(scheduledPostId);
    
    if (!post) {
      return res.status(404).json({ error: 'Scheduled post not found' });
    }

    if (post.status !== 'pending') {
      return res.status(400).json({ 
        error: `Cannot cancel post with status: ${post.status}`,
        hint: 'Only pending posts can be cancelled'
      });
    }

    post.status = 'cancelled';
    await post.save();

    res.json({
      success: true,
      message: 'Scheduled post cancelled successfully'
    });

  } catch (error) {
    console.error('Error cancelling scheduled post:', error);
    res.status(500).json({ 
      error: 'Failed to cancel scheduled post', 
      details: error.message 
    });
  }
});

// Download Campaign PDF endpoint
app.post('/api/campaign/download', async (req, res) => {
  try {
    const { sessionId } = req.body;
    
    const session = await ChatSession.findOne({ sessionId });
    if (!session) {
      return res.status(404).json({ error: 'Session not found' });
    }

    const doc = new PDFDocument({ margin: 50 });
    
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename=campaign-${sessionId}.pdf`);
    
    doc.pipe(res);

    doc.fontSize(24).font('Helvetica-Bold').text('Campaign Package', { align: 'center' });
    doc.moveDown();
    doc.fontSize(10).font('Helvetica').text(`Generated: ${new Date().toLocaleString()}`, { align: 'center' });
    doc.moveDown(2);

    // Strategy Section
    if (session.campaignStrategy) {
      doc.fontSize(18).font('Helvetica-Bold').text('Campaign Strategy');
      doc.moveDown();
      doc.fontSize(12).font('Helvetica-Bold').text('Core Message:');
      doc.fontSize(10).font('Helvetica').text(session.campaignStrategy.coreMessage || 'N/A');
      doc.moveDown();
      doc.fontSize(12).font('Helvetica-Bold').text('Tone:');
      doc.fontSize(10).font('Helvetica').text(session.campaignStrategy.tone || 'N/A');
      doc.moveDown();
      
      if (session.campaignStrategy.targetAudience) {
        doc.fontSize(12).font('Helvetica-Bold').text('Target Audience:');
        doc.fontSize(10).font('Helvetica').text(session.campaignStrategy.targetAudience.primary || 'N/A');
        doc.moveDown();
      }
      
      if (session.campaignStrategy.keyMessagingPillars) {
        doc.fontSize(12).font('Helvetica-Bold').text('Key Messaging Pillars:');
        session.campaignStrategy.keyMessagingPillars.forEach((pillar, i) => {
          doc.fontSize(10).font('Helvetica').text(`${i + 1}. ${pillar}`);
        });
        doc.moveDown();
      }
      doc.addPage();
    }

    // Market Research Section
    if (session.marketResearch) {
      doc.fontSize(18).font('Helvetica-Bold').text('Market Research & Influencers');
      doc.moveDown();
      
      if (session.marketResearch.localInfluencers) {
        session.marketResearch.localInfluencers.forEach((influencer, i) => {
          doc.fontSize(12).font('Helvetica-Bold').text(`${i + 1}. ${influencer.name}`);
          doc.fontSize(10).font('Helvetica').text(`Username: ${influencer.username}`);
          doc.text(`Followers: ${influencer.followers?.toLocaleString() || 'N/A'}`);
          doc.text(`Reason: ${influencer.reason}`);
          doc.moveDown();
        });
      }
      
      if (session.marketResearch.trendingHashtags) {
        doc.fontSize(12).font('Helvetica-Bold').text('Trending Hashtags:');
        doc.fontSize(10).font('Helvetica').text(session.marketResearch.trendingHashtags.join(' '));
        doc.moveDown();
      }
      doc.addPage();
    }

    // Copy Section
    if (session.campaignContent) {
      doc.fontSize(18).font('Helvetica-Bold').text('Marketing Copy');
      doc.moveDown();
      doc.fontSize(10).font('Helvetica').text(session.campaignContent.content || 'N/A');
      doc.moveDown();
      
      if (session.campaignContent.hashtags) {
        doc.fontSize(12).font('Helvetica-Bold').text('Hashtags:');
        doc.fontSize(10).font('Helvetica').text(session.campaignContent.hashtags.join(' '));
        doc.moveDown();
      }
      
      if (session.campaignContent.callToAction) {
        doc.fontSize(12).font('Helvetica-Bold').text('Call to Action:');
        doc.fontSize(10).font('Helvetica').text(session.campaignContent.callToAction);
        doc.moveDown();
      }
      doc.addPage();
    }

    // Media Plan Section
    if (session.mediaPlan) {
      doc.fontSize(18).font('Helvetica-Bold').text('Media Plan & Content Calendar');
      doc.moveDown();
      
      if (session.mediaPlan.channelStrategy) {
        doc.fontSize(14).font('Helvetica-Bold').text('Channel Strategy:');
        doc.moveDown(0.5);
        session.mediaPlan.channelStrategy.forEach(channel => {
          doc.fontSize(10).font('Helvetica').text(`${channel.channel} (${channel.role}): ${channel.focus}`);
        });
        doc.moveDown();
      }
      
      if (session.mediaPlan.postingSchedule) {
        doc.fontSize(14).font('Helvetica-Bold').text('Weekly Posting Schedule:');
        doc.moveDown(0.5);
        session.mediaPlan.postingSchedule.forEach(post => {
          doc.fontSize(10).font('Helvetica').text(`${post.day} ${post.time} - ${post.platform}: ${post.contentType}`);
        });
        doc.moveDown();
      }
      
      if (session.mediaPlan.budgetAllocation) {
        doc.fontSize(14).font('Helvetica-Bold').text('Budget Allocation:');
        doc.fontSize(10).font('Helvetica').text(`Organic: ${session.mediaPlan.budgetAllocation.organic}`);
        doc.text(`Paid: ${session.mediaPlan.budgetAllocation.paid}`);
        doc.moveDown();
      }
    }

    // Visual Concept with Image
    if (session.visualConcept) {
      doc.addPage();
      doc.fontSize(18).font('Helvetica-Bold').text('Visual Concept');
      doc.moveDown();
      doc.fontSize(12).font('Helvetica-Bold').text('Visual Type:');
      doc.fontSize(10).font('Helvetica').text(session.visualConcept.visualType || 'N/A');
      doc.moveDown();
      doc.fontSize(12).font('Helvetica-Bold').text('Theme:');
      doc.fontSize(10).font('Helvetica').text(session.visualConcept.theme || 'N/A');
      doc.moveDown();
      doc.fontSize(12).font('Helvetica-Bold').text('Layout:');
      doc.fontSize(10).font('Helvetica').text(session.visualConcept.layout || 'N/A');
      doc.moveDown();
      
      let imagePath = null;
      
      const messagesWithImages = session.messages.filter(m => m.imageData?.path);
      if (messagesWithImages.length > 0) {
        const lastMessage = messagesWithImages[messagesWithImages.length - 1];
        imagePath = lastMessage.imageData.path;
      }
      
      if (!imagePath) {
        const generatedImagesPath = path.join(__dirname, 'generated_images');
        if (fs.existsSync(generatedImagesPath)) {
          const files = fs.readdirSync(generatedImagesPath)
            .filter(f => f.endsWith('.png') || f.endsWith('.jpg') || f.endsWith('.jpeg'))
            .sort((a, b) => {
              const aStat = fs.statSync(path.join(generatedImagesPath, a));
              const bStat = fs.statSync(path.join(generatedImagesPath, b));
              return bStat.mtime - aStat.mtime;
            });
          
          if (files.length > 0) {
            imagePath = path.join('generated_images', files[0]);
          }
        }
      }
      
      if (imagePath) {
        const fullImagePath = path.isAbsolute(imagePath) ? imagePath : path.join(__dirname, imagePath);
        
        if (fs.existsSync(fullImagePath)) {
          try {
            doc.moveDown();
            doc.image(fullImagePath, {
              fit: [500, 400],
              align: 'center'
            });
          } catch (err) {
            console.error('Error adding image to PDF:', err);
            doc.fontSize(10).font('Helvetica').fillColor('red')
              .text('(Image could not be embedded in PDF)', { align: 'center' });
          }
        } else {
          doc.fontSize(10).font('Helvetica').fillColor('red')
            .text('(Image file not found)', { align: 'center' });
        }
      } else {
        doc.fontSize(10).font('Helvetica').fillColor('gray')
          .text('(No image generated for this campaign)', { align: 'center' });
      }
    }

    doc.end();

  } catch (error) {
    console.error('Error generating PDF:', error);
    res.status(500).json({ error: 'Failed to generate PDF', details: error.message });
  }
});

// Helper function for posting to YouTube

app.post('/api/campaign/post', async (req, res) => {
  try {
    const { sessionId } = req.body;
    
    const result = await postToYouTubeHelper(sessionId);

    res.json({
      success: true,
      message: 'Posted to YouTube successfully',
      videoId: result.videoId,
      videoUrl: result.videoUrl,
      videoTitle: result.videoTitle
    });

  } catch (error) {
    console.error('❌ Error posting to YouTube:', error);
    
    try {
      const files = fs.readdirSync(generatedImagesDir).filter(f => f.startsWith('video_'));
      files.forEach(file => {
        const filePath = path.join(generatedImagesDir, file);
        if (fs.existsSync(filePath)) {
          fs.unlinkSync(filePath);
        }
      });
    } catch (cleanupErr) {
      console.error('Error during cleanup:', cleanupErr);
    }
    
    let errorHint = 'Check server logs for details';
    if (error.message.includes('credentials')) {
      errorHint = 'Run: node generate-oauth-token.js';
    } else if (error.message.includes('quota')) {
      errorHint = 'YouTube API daily quota exceeded (10,000 units/day)';
    } else if (error.message.includes('Invalid request')) {
      errorHint = 'Check your OAuth consent screen and test users';
    }
    
    res.status(500).json({ 
      error: 'Failed to post to YouTube', 
      details: error.message,
      hint: errorHint
    });
  }
});

app.use('/generated_images', express.static(generatedImagesDir));

async function extractTextFromFile(filePath, mimeType) {
  try {
    if (mimeType.startsWith('image/')) {
      return `[Image file uploaded: ${path.basename(filePath)}]`;
    } else if (mimeType === 'application/pdf') {
      return `[PDF file uploaded: ${path.basename(filePath)}. Note: PDF text extraction not implemented in this basic version.]`;
    } else if (mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') {
      return `[DOCX file uploaded: ${path.basename(filePath)}. Note: DOCX text extraction not implemented in this basic version.]`;
    }
    return `[File uploaded: ${path.basename(filePath)}]`;
  } catch (error) {
    console.error('Error extracting text from file:', error);
    return `[File uploaded but could not extract text: ${path.basename(filePath)}]`;
  }
}

async function callGeminiAPI(messages) {
  try {
    const { GoogleGenerativeAI } = require('@google/generative-ai');
    const genAI = new GoogleGenerativeAI(GEMINI_API_KEY);
    
    const model = genAI.getGenerativeModel({ 
      model: 'gemini-2.5-flash',
      generationConfig: {
        temperature: 0.7,
        maxOutputTokens: 8192,
      }
    });

    let conversationHistory = '';
    messages.forEach(msg => {
      if (msg.role === 'system') {
        conversationHistory += `System: ${msg.content}\n\n`;
      } else if (msg.role === 'user') {
        conversationHistory += `User: ${msg.content}\n\n`;
      } else if (msg.role === 'assistant') {
        conversationHistory += `Assistant: ${msg.content}\n\n`;
      }
    });

    const result = await model.generateContent(conversationHistory);
    const response = result.response;
    return response.text();
  } catch (error) {
    console.error('Error calling Gemini API:', error.message);
    throw new Error('Failed to get response from AI service');
  }
}

class CrewAIOrchestrator {
  constructor(sessionId) {
    this.sessionId = sessionId;
    this.shortTermMemory = new Map();
    this.agents = {
      strategy: handleStrategy,
      copywriting: handleCopywriting,
      image: handleImage,
      marketResearch: handleMarketResearch,
      mediaPlanning: handleMediaPlanning
    };
  }

  async loadShortTermMemory() {
    try {
      const session = await ChatSession.findOne({ sessionId: this.sessionId });
      if (session && session.shortTermMemory) {
        session.shortTermMemory.forEach(item => {
          if (!item.expiresAt || item.expiresAt > new Date()) {
            this.shortTermMemory.set(item.key, item.value);
          }
        });
      }
    } catch (error) {
      console.error('Error loading short-term memory:', error);
    }
  }

  async saveShortTermMemory(key, value, ttlMinutes = 60) {
    this.shortTermMemory.set(key, value);
    
    try {
      const session = await ChatSession.findOne({ sessionId: this.sessionId });
      if (session) {
        const existingIndex = session.shortTermMemory.findIndex(item => item.key === key);
        const memoryItem = {
          key,
          value,
          timestamp: new Date(),
          expiresAt: new Date(Date.now() + ttlMinutes * 60 * 1000)
        };
        
        if (existingIndex >= 0) {
          session.shortTermMemory[existingIndex] = memoryItem;
        } else {
          session.shortTermMemory.push(memoryItem);
        }
        
        await session.save();
      }
    } catch (error) {
      console.error('Error saving short-term memory:', error);
    }
  }

  getShortTermMemory(key) {
    return this.shortTermMemory.get(key);
  }

  async determineIntent(userMessage) {
    const lowerMessage = userMessage.toLowerCase();
    
    if (lowerMessage.includes('edit') || lowerMessage.includes('change') || lowerMessage.includes('modify')) {
      return 'edit_request';
    }
    
    if (lowerMessage.includes('campaign') || 
        lowerMessage.includes('strategy') || 
        lowerMessage.includes('marketing') ||
        lowerMessage.includes('brief') ||
        lowerMessage.includes('create') ||
        lowerMessage.includes('generate')) {
      return 'full_campaign';
    }
    
    return 'general_chat';
  }

  async orchestrate(userMessage, conversationHistory) {
    await this.loadShortTermMemory();
    
    const intent = await this.determineIntent(userMessage);
    
    if (intent === 'edit_request') {
      return await this.handleEditRequest(userMessage, conversationHistory);
    }
    
    if (intent === 'full_campaign') {
      return await this.handleFullCampaign(userMessage, conversationHistory);
    }
    
    return await this.handleGeneralChat(userMessage, conversationHistory);
  }

  async handleEditRequest(userMessage, conversationHistory) {
    try {
      console.log('\n=== HANDLING EDIT REQUEST ===\n');
      
      const lastStrategy = this.getShortTermMemory('last_strategy');
      const lastContent = this.getShortTermMemory('last_content');
      const lastVisual = this.getShortTermMemory('last_visual');
      const lastResearch = this.getShortTermMemory('last_research');
      const lastMediaPlan = this.getShortTermMemory('last_media_plan');
      
      const editPrompt = `You are a campaign editor. The user wants to make edits to the existing campaign.

User's edit request: ${userMessage}

Current Campaign Data:
Strategy: ${JSON.stringify(lastStrategy, null, 2)}
Content: ${JSON.stringify(lastContent, null, 2)}
Visual: ${JSON.stringify(lastVisual, null, 2)}
Research: ${JSON.stringify(lastResearch, null, 2)}
Media Plan: ${JSON.stringify(lastMediaPlan, null, 2)}

Please identify what needs to be changed and regenerate only the affected components. Return your response in this JSON format:
{
  "componentsToUpdate": ["strategy", "copy", "image", "research", "mediaPlan"],
  "editReason": "Brief explanation of changes",
  "updatedStrategy": {...},
  "updatedContent": {...},
  "updatedVisual": {...},
  "updatedResearch": {...},
  "updatedMediaPlan": {...}
}`;

      const context = this.prepareContextForAgent(conversationHistory);
      const messages = [
        { role: 'system', content: 'You are a campaign editing assistant.' },
        { role: 'user', content: editPrompt }
      ];
      
      const editResponse = await callGeminiAPI(messages);
      
      let editInstructions;
      try {
        const cleaned = editResponse.trim().replace(/```json\n?/g, '').replace(/```\n?/g, '');
        editInstructions = JSON.parse(cleaned);
      } catch (e) {
        console.error('Failed to parse edit instructions:', e);
        return {
          response: 'I understand you want to make edits. Could you please be more specific about what you would like to change?',
          agentType: 'edit',
          error: true
        };
      }

      const componentsToUpdate = editInstructions.componentsToUpdate || [];
      const results = {
        strategy: lastStrategy,
        content: lastContent,
        visual: lastVisual,
        research: lastResearch,
        mediaPlan: lastMediaPlan,
        imagePath: null
      };

      if (componentsToUpdate.includes('strategy') && editInstructions.updatedStrategy) {
        results.strategy = editInstructions.updatedStrategy;
        await this.saveShortTermMemory('last_strategy', results.strategy);
      }

      if (componentsToUpdate.includes('copy') && editInstructions.updatedContent) {
        results.content = editInstructions.updatedContent;
        await this.saveShortTermMemory('last_content', results.content);
      }

      if (componentsToUpdate.includes('image')) {
        const imageResult = await this.agents.image(
          results.strategy || lastStrategy,
          results.content?.content || lastContent?.content,
          { hashtags: [], memes: [], generateImage: true }
        );
        if (imageResult.success) {
          results.visual = imageResult.visualConcept;
          results.imagePath = imageResult.image?.imagePath;
          await this.saveShortTermMemory('last_visual', results.visual);
        }
      }

      if (componentsToUpdate.includes('research') && editInstructions.updatedResearch) {
        results.research = editInstructions.updatedResearch;
        await this.saveShortTermMemory('last_research', results.research);
      }

      if (componentsToUpdate.includes('mediaPlan') && editInstructions.updatedMediaPlan) {
        results.mediaPlan = editInstructions.updatedMediaPlan;
        await this.saveShortTermMemory('last_media_plan', results.mediaPlan);
      }

      const session = await ChatSession.findOne({ sessionId: this.sessionId });
      if (session) {
        if (results.strategy) session.campaignStrategy = results.strategy;
        if (results.content) session.campaignContent = results.content;
        if (results.visual) session.visualConcept = results.visual;
        if (results.research) session.marketResearch = results.research;
        if (results.mediaPlan) session.mediaPlan = results.mediaPlan;
        await session.save();
      }

      const completeResponse = this.formatCompleteResponse(
        results.strategy,
        results.content,
        results.visual,
        results.research,
        results.mediaPlan,
        results.imagePath ? { imagePath: results.imagePath } : null
      );

      return {
        response: `Changes applied: ${editInstructions.editReason}\n\n${completeResponse}`,
        agentType: 'edit',
        data: results,
        imagePath: results.imagePath
      };

    } catch (error) {
      console.error('Error handling edit request:', error);
      return {
        response: `I encountered an issue while applying your edits: ${error.message}`,
        agentType: 'edit',
        error: true
      };
    }
  }

  async handleFullCampaign(userMessage, conversationHistory) {
    try {
      console.log('\n=== STARTING FULL CAMPAIGN WORKFLOW ===\n');
      
      let session = await ChatSession.findOne({ sessionId: this.sessionId });
      
      if (!session) {
        console.log(`Session ${this.sessionId} not found, creating it...`);
        session = new ChatSession({
          sessionId: this.sessionId,
          userId: 'anonymous',
          title: 'Campaign Generation',
          messages: [],
          isActive: true
        });
        await session.save();
        console.log(`Session ${this.sessionId} created successfully`);
      }

      if (session.pendingFeedbackStep) {
        return {
          response: `Please provide feedback on the ${session.pendingFeedbackStep} before proceeding.`,
          agentType: 'feedback_pending',
          requiresFeedback: false
        };
      }

      console.log('STEP 1: Generating Campaign Strategy...');
      const context = this.prepareContextForAgent(conversationHistory);
      const strategyResult = await this.agents.strategy(userMessage, context);
      
      if (!strategyResult.success) {
        throw new Error('Strategy generation failed');
      }
      
      console.log('Strategy generated successfully');
      await this.saveShortTermMemory('last_strategy', strategyResult.strategy);
      
      session = await ChatSession.findOne({ sessionId: this.sessionId });
      
      if (session) {
        session.campaignStrategy = strategyResult.strategy;
        session.currentWorkflowStep = 'strategy';
        session.pendingFeedbackStep = 'strategy';
        await session.save();
      }

      const strategyResponse = this.formatStrategyResponse(strategyResult.strategy);

      return {
        response: strategyResponse,
        agentType: 'strategy',
        requiresFeedback: true,
        feedbackStep: 'strategy',
        data: {
          strategy: strategyResult.strategy
        },
        metadata: strategyResult.metadata
      };

    } catch (error) {
      console.error('Error in full campaign workflow:', error);
      return {
        response: `I encountered an issue while generating the campaign: ${error.message}. Please try again with more details.`,
        agentType: 'full_campaign',
        error: true
      };
    }
  }

  formatStrategyResponse(strategy) {
    return '## ✅ CAMPAIGN STRATEGY GENERATED\n\nYour strategy is ready for review. Expand the details below.';
  }

  async handleGeneralChat(userMessage, conversationHistory) {
    try {
      let messages = [];
      
      if (conversationHistory && conversationHistory.length > 0) {
        messages = conversationHistory.map(msg => ({
          role: msg.role,
          content: msg.content
        }));
      }
      
      messages.unshift({
        role: 'system',
        content: 'You are Relatus.AI, a helpful and intelligent AI assistant specialized in marketing and campaign strategy. Provide clear, concise, and accurate responses. Be professional yet friendly in your responses. Never use emojis in your responses.'
      });
      
      messages.push({
        role: 'user',
        content: userMessage
      });
      
      const aiResponse = await callGeminiAPI(messages);
      
      return {
        response: aiResponse,
        agentType: 'general',
        metadata: {
          model: 'gemini-2.5-flash',
          timestamp: new Date().toISOString()
        }
      };
    } catch (error) {
      console.error('Error in general chat handling:', error);
      throw error;
    }
  }

  prepareContextForAgent(conversationHistory) {
    if (!conversationHistory || conversationHistory.length === 0) {
      return [];
    }
    
    return conversationHistory.slice(-10).map(msg => ({
      role: msg.role,
      content: msg.content,
      timestamp: msg.timestamp
    }));
  }

  formatCompleteResponse(strategy, copy, visualConcept, research, mediaPlan, imageData) {
    return '## ✅ COMPLETE CAMPAIGN PACKAGE GENERATED\n\nYour campaign is ready! Review all components below and use the action buttons to download or post to YouTube.';
  }
}

// Feedback endpoint
app.post('/api/feedback', async (req, res) => {
  try {
    const { sessionId, feedbackStep, approved, feedback } = req.body;

    if (!sessionId || !feedbackStep) {
      return res.status(400).json({ error: 'Missing required parameters' });
    }

    const session = await ChatSession.findOne({ sessionId });
    if (!session) {
      return res.status(404).json({ error: 'Session not found' });
    }

    const orchestrator = new CrewAIOrchestrator(sessionId);
    await orchestrator.loadShortTermMemory();

    if (approved) {
      session.pendingFeedbackStep = null;
      
      let nextResult;
      
      switch (feedbackStep) {
        case 'strategy':
          console.log('Strategy approved, generating copywriting...');
          const strategy = orchestrator.getShortTermMemory('last_strategy');
          const researchResult = await orchestrator.agents.marketResearch('', []);
          
          await orchestrator.saveShortTermMemory('last_research', researchResult.research);
          session.marketResearch = researchResult.research;
          
          const copyResult = await orchestrator.agents.copywriting(strategy, {
            hashtags: researchResult.research?.trendingHashtags || [],
            memes: [],
            contentType: 'socialMediaCaption'
          });
          
          await orchestrator.saveShortTermMemory('last_content', copyResult.content);
          session.campaignContent = copyResult.content;
          session.currentWorkflowStep = 'copy';
          session.pendingFeedbackStep = 'copy';
          await session.save();
          
          nextResult = {
            response: '## ✅ MARKETING COPY GENERATED\n\nYour copy is ready for review. Expand the details below.',
            agentType: 'copywriting',
            requiresFeedback: true,
            feedbackStep: 'copy',
            data: { copy: copyResult.content, research: researchResult.research },
            metadata: copyResult.metadata
          };
          break;
          
        case 'copy':
          console.log('Copy approved, generating visuals...');
          const lastStrategy = orchestrator.getShortTermMemory('last_strategy');
          const lastContent = orchestrator.getShortTermMemory('last_content');
          const lastResearch = orchestrator.getShortTermMemory('last_research');
          
          const imageResult = await orchestrator.agents.image(
            lastStrategy,
            lastContent.content,
            {
              hashtags: lastContent.hashtags || [],
              memes: [],
              generateImage: true
            }
          );
          
          await orchestrator.saveShortTermMemory('last_visual', imageResult.visualConcept);
          await orchestrator.saveShortTermMemory('last_image_path', imageResult.image?.imagePath);
          session.visualConcept = imageResult.visualConcept;
          session.currentWorkflowStep = 'image';
          session.pendingFeedbackStep = 'image';
          await session.save();
          
          nextResult = {
            response: '## ✅ VISUAL CONCEPT GENERATED\n\nYour image has been created. Review it below.',
            agentType: 'image',
            requiresFeedback: true,
            feedbackStep: 'image',
            data: { 
              visualConcept: imageResult.visualConcept,
              imagePath: imageResult.image?.imagePath 
            },
            imagePath: imageResult.image?.imagePath,
            metadata: imageResult.metadata
          };
          break;
          
        case 'image':
          console.log('Image approved, generating media plan...');
          const finalStrategy = orchestrator.getShortTermMemory('last_strategy');
          
          const mediaPlanResult = await orchestrator.agents.mediaPlanning('', {
            context: [],
            strategyData: finalStrategy
          });
          
          await orchestrator.saveShortTermMemory('last_media_plan', mediaPlanResult.mediaPlan);
          session.mediaPlan = mediaPlanResult.mediaPlan;
          session.currentWorkflowStep = 'complete';
          session.pendingFeedbackStep = null;
          await session.save();
          
          const allStrategy = orchestrator.getShortTermMemory('last_strategy');
          const allContent = orchestrator.getShortTermMemory('last_content');
          const allVisual = orchestrator.getShortTermMemory('last_visual');
          const allResearch = orchestrator.getShortTermMemory('last_research');
          const allImagePath = orchestrator.getShortTermMemory('last_image_path');
          
          const completeResponse = orchestrator.formatCompleteResponse(
            allStrategy,
            allContent,
            allVisual,
            allResearch,
            mediaPlanResult.mediaPlan,
            allImagePath ? { imagePath: allImagePath } : null
          );
          
          nextResult = {
            response: completeResponse,
            agentType: 'full_campaign',
            requiresFeedback: false,
            data: {
              strategy: allStrategy,
              copy: allContent,
              visualConcept: allVisual,
              research: allResearch,
              mediaPlan: mediaPlanResult.mediaPlan,
              imagePath: allImagePath
            },
            imagePath: allImagePath
          };
          break;
          
        default:
          return res.status(400).json({ error: 'Invalid feedback step' });
      }
      
      return res.json(nextResult);
      
    } else {
      if (!feedback || feedback.trim() === '') {
        return res.status(400).json({ error: 'Feedback text is required' });
      }
      
      let regeneratedResult;
      
      switch (feedbackStep) {
        case 'strategy':
          console.log('Regenerating strategy with feedback...');
          const strategyPrompt = `Previous strategy needs revision. User feedback: ${feedback}\n\nPlease regenerate the campaign strategy incorporating this feedback.`;
          const strategyResult = await orchestrator.agents.strategy(strategyPrompt, []);
          
          await orchestrator.saveShortTermMemory('last_strategy', strategyResult.strategy);
          session.campaignStrategy = strategyResult.strategy;
          await session.save();
          
          regeneratedResult = {
            response: '## ✅ STRATEGY UPDATED\n\nYour revised strategy is ready. Review the changes below.',
            agentType: 'strategy',
            requiresFeedback: true,
            feedbackStep: 'strategy',
            data: { strategy: strategyResult.strategy },
            metadata: strategyResult.metadata
          };
          break;
          
        case 'copy':
          console.log('Regenerating copy with feedback...');
          const strategy = orchestrator.getShortTermMemory('last_strategy');
          const lastResearch = orchestrator.getShortTermMemory('last_research');
          
          const copyPrompt = `User feedback on copy: ${feedback}\n\nPlease regenerate the marketing copy incorporating this feedback while maintaining alignment with the strategy.`;
          
          const copyResult = await orchestrator.agents.copywriting(strategy, {
            hashtags: lastResearch?.trendingHashtags || [],
            memes: [],
            contentType: 'socialMediaCaption',
            userFeedback: feedback
          });
          
          await orchestrator.saveShortTermMemory('last_content', copyResult.content);
          session.campaignContent = copyResult.content;
          await session.save();
          
          regeneratedResult = {
            response: '## ✅ COPY UPDATED\n\nYour revised copy is ready. Review the changes below.',
            agentType: 'copywriting',
            requiresFeedback: true,
            feedbackStep: 'copy',
            data: { copy: copyResult.content },
            metadata: copyResult.metadata
          };
          break;
          
        case 'image':
          console.log('Regenerating image with feedback...');
          const currentStrategy = orchestrator.getShortTermMemory('last_strategy');
          const currentContent = orchestrator.getShortTermMemory('last_content');
          const currentImagePath = orchestrator.getShortTermMemory('last_image_path');
          
          const newImageResult = await regenerateImageWithFeedback(
            currentStrategy,
            currentContent.content,
            currentImagePath,
            feedback
          );
          
          await orchestrator.saveShortTermMemory('last_visual', newImageResult.visualConcept);
          await orchestrator.saveShortTermMemory('last_image_path', newImageResult.image?.imagePath);
          session.visualConcept = newImageResult.visualConcept;
          await session.save();
          
          regeneratedResult = {
            response: '## ✅ VISUAL UPDATED\n\nYour revised image has been generated. Review it below.',
            agentType: 'image',
            requiresFeedback: true,
            feedbackStep: 'image',
            data: { 
              visualConcept: newImageResult.visualConcept,
              imagePath: newImageResult.image?.imagePath 
            },
            imagePath: newImageResult.image?.imagePath,
            metadata: newImageResult.metadata
          };
          break;
          
        default:
          return res.status(400).json({ error: 'Invalid feedback step' });
      }
      
      return res.json(regeneratedResult);
    }

  } catch (error) {
    console.error('Error handling feedback:', error);
    res.status(500).json({
      error: 'Failed to process feedback',
      details: error.message
    });
  }
});

// Main chat endpoint
app.post('/api/chat', upload.single('file'), async (req, res) => {
  try {
    const { message, context, sessionId, userId } = req.body;
    let userMessage = message || '';

    let fileInfo = null;
    if (req.file) {
      console.log('File uploaded:', req.file);
      
      const extractedText = await extractTextFromFile(req.file.path, req.file.mimetype);
      userMessage += `\n\nFile content: ${extractedText}`;

      fileInfo = {
        name: req.file.originalname,
        type: req.file.mimetype,
        size: req.file.size
      };

      fs.unlink(req.file.path, (err) => {
        if (err) console.error('Error deleting file:', err);
      });
    }

    let conversationHistory = [];
    if (context) {
      try {
        conversationHistory = JSON.parse(context);
      } catch (error) {
        console.error('Error parsing context:', error);
      }
    }

    const currentSessionId = sessionId || `session_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    const currentUserId = userId || 'anonymous';
    
    let chatSession = await ChatSession.findOne({ sessionId: currentSessionId });
    
    if (!chatSession) {
      console.log(`Creating new session: ${currentSessionId} for user: ${currentUserId}`);
      chatSession = new ChatSession({
        sessionId: currentSessionId,
        userId: currentUserId,
        title: userMessage.substring(0, 50) || 'New Chat',
        messages: [],
        isActive: true
      });
      await chatSession.save();
    } else {
      if (chatSession.userId === 'anonymous' && currentUserId !== 'anonymous') {
        chatSession.userId = currentUserId;
        await chatSession.save();
      }
    }

    const orchestrator = new CrewAIOrchestrator(currentSessionId);
    const orchestratorResult = await orchestrator.orchestrate(userMessage, conversationHistory);
    
    const aiResponse = orchestratorResult.response;
    const agentType = orchestratorResult.agentType;

    const userMessageDoc = {
      messageId: `msg_${Date.now()}_user`,
      type: 'user',
      content: message || `File uploaded: ${fileInfo?.name || 'Unknown file'}`,
      timestamp: new Date(),
      ...(fileInfo && { file: fileInfo })
    };

    const botMessageDoc = {
      messageId: `msg_${Date.now() + 1}_bot`,
      type: agentType === 'general' ? 'bot' : 'agent',
      content: aiResponse,
      timestamp: new Date(),
      agentType: agentType,
      requiresFeedback: orchestratorResult.requiresFeedback || false,
      feedbackStep: orchestratorResult.feedbackStep || null,
      feedbackReceived: false,
      ...(orchestratorResult.imagePath && { 
        imageData: { 
          path: orchestratorResult.imagePath.replace(/\\/g, '/'),
          mimeType: 'image/png'
        }
      })
    };

    chatSession = await ChatSession.findOne({ sessionId: currentSessionId });
    
    if (chatSession) {
      chatSession.messages.push(userMessageDoc, botMessageDoc);
      chatSession.title = chatSession.messages[0]?.content?.substring(0, 50) || 'New Chat';
      chatSession.userId = currentUserId;
      await chatSession.save();
    }

    console.log(`Chat session saved: ${currentSessionId} for user: ${currentUserId}`);

    res.json({
      response: aiResponse,
      sessionId: currentSessionId,
      agentType: agentType,
      timestamp: new Date().toISOString(),
      requiresFeedback: orchestratorResult.requiresFeedback || false,
      feedbackStep: orchestratorResult.feedbackStep || null,
      ...(orchestratorResult.metadata && { metadata: orchestratorResult.metadata }),
      ...(orchestratorResult.data && { data: orchestratorResult.data }),
      ...(orchestratorResult.imagePath && { imagePath: orchestratorResult.imagePath })
    });

  } catch (error) {
    console.error('Error in chat endpoint:', error);
    
    let statusCode = 500;
    let errorMessage = 'Internal server error';

    if (error.message.includes('Failed to get response from AI service')) {
      statusCode = 502;
      errorMessage = 'AI service is temporarily unavailable';
    } else if (error.message.includes('Unsupported file type')) {
      statusCode = 400;
      errorMessage = 'Unsupported file type';
    } else if (error.message.includes('File too large')) {
      statusCode = 400;
      errorMessage = 'File size exceeds limit';
    }

    res.status(statusCode).json({
      error: errorMessage,
      details: error.message
    });
  }
});

app.put('/api/messages/:messageId/edit', async (req, res) => {
  try {
    const { messageId } = req.params;
    const { sessionId, newContent } = req.body;

    const session = await ChatSession.findOne({ sessionId: sessionId });
    if (!session) {
      return res.status(404).json({ error: 'Session not found' });
    }

    const messageIndex = session.messages.findIndex(m => m.messageId === messageId);
    if (messageIndex === -1) {
      return res.status(404).json({ error: 'Message not found' });
    }

    const message = session.messages[messageIndex];
    
    if (!message.editHistory) {
      message.editHistory = [];
    }
    message.editHistory.push({
      content: message.content,
      timestamp: new Date()
    });
    
    message.content = newContent;
    message.isEdited = true;

    await session.save();

    res.json({
      success: true,
      message: 'Message updated successfully',
      updatedMessage: message
    });

  } catch (error) {
    console.error('Error editing message:', error);
    res.status(500).json({
      error: 'Failed to edit message',
      details: error.message
    });
  }
});

app.get('/api/sessions', async (req, res) => {
  try {
    const { userId = 'anonymous', limit = 20 } = req.query;
    
    const sessions = await ChatSession.find({ 
      userId: userId,
      isActive: true 
    })
    .select('sessionId title createdAt updatedAt')
    .sort({ updatedAt: -1 })
    .limit(parseInt(limit));

    res.json({
      sessions: sessions.map(session => ({
        id: session.sessionId,
        title: session.title,
        createdAt: session.createdAt,
        updatedAt: session.updatedAt
      }))
    });

  } catch (error) {
    console.error('Error fetching sessions:', error);
    res.status(500).json({
      error: 'Failed to fetch chat sessions',
      details: error.message
    });
  }
});

app.get('/api/sessions/:sessionId', async (req, res) => {
  try {
    const { sessionId } = req.params;
    
    const session = await ChatSession.findOne({ 
      sessionId: sessionId,
      isActive: true 
    });

    if (!session) {
      return res.status(404).json({
        error: 'Chat session not found'
      });
    }

    res.json({
      id: session.sessionId,
      title: session.title,
      messages: session.messages.map(msg => ({
        id: msg.messageId,
        type: msg.type,
        content: msg.content,
        timestamp: msg.timestamp,
        agentType: msg.agentType,
        isEdited: msg.isEdited,
        requiresFeedback: msg.requiresFeedback,
        feedbackStep: msg.feedbackStep,
        feedbackReceived: msg.feedbackReceived,
        ...(msg.file && { file: msg.file }),
        ...(msg.imageData && { imageData: msg.imageData })
      })),
      campaignStrategy: session.campaignStrategy,
      campaignContent: session.campaignContent,
      visualConcept: session.visualConcept,
      marketResearch: session.marketResearch,
      mediaPlan: session.mediaPlan,
      createdAt: session.createdAt,
      updatedAt: session.updatedAt
    });

  } catch (error) {
    console.error('Error fetching session:', error);
    res.status(500).json({
      error: 'Failed to fetch chat session',
      details: error.message
    });
  }
});

app.get('/api/sessions/:sessionId/strategy', async (req, res) => {
  try {
    const { sessionId } = req.params;
    
    const session = await ChatSession.findOne({ 
      sessionId: sessionId,
      isActive: true 
    });

    if (!session) {
      return res.status(404).json({
        error: 'Chat session not found'
      });
    }

    if (!session.campaignStrategy) {
      return res.status(404).json({
        error: 'No campaign strategy found for this session'
      });
    }

    res.json({
      sessionId: session.sessionId,
      strategy: session.campaignStrategy,
      timestamp: session.updatedAt
    });

  } catch (error) {
    console.error('Error fetching strategy:', error);
    res.status(500).json({
      error: 'Failed to fetch campaign strategy',
      details: error.message
    });
  }
});

app.get('/api/sessions/:sessionId/mediaplan', async (req, res) => {
  try {
    const { sessionId } = req.params;
    
    const session = await ChatSession.findOne({ 
      sessionId: sessionId,
      isActive: true 
    });

    if (!session) {
      return res.status(404).json({
        error: 'Chat session not found'
      });
    }

    if (!session.mediaPlan) {
      return res.status(404).json({
        error: 'No media plan found for this session'
      });
    }

    res.json({
      sessionId: session.sessionId,
      mediaPlan: session.mediaPlan,
      timestamp: session.updatedAt
    });

  } catch (error) {
    console.error('Error fetching media plan:', error);
    res.status(500).json({
      error: 'Failed to fetch media plan',
      details: error.message
    });
  }
});

app.delete('/api/sessions/:sessionId', async (req, res) => {
  try {
    const { sessionId } = req.params;
    
    const result = await ChatSession.updateOne(
      { sessionId: sessionId },
      { isActive: false }
    );

    if (result.matchedCount === 0) {
      return res.status(404).json({
        error: 'Chat session not found'
      });
    }

    res.json({
      message: 'Chat session deleted successfully',
      sessionId: sessionId
    });

  } catch (error) {
    console.error('Error deleting session:', error);
    res.status(500).json({
      error: 'Failed to delete chat session',
      details: error.message
    });
  }
});

app.get('/api/health', async (req, res) => {
  let dbStatus = 'disconnected';
  try {
    if (mongoose.connection.readyState === 1) {
      dbStatus = 'connected';
    }
  } catch (error) {
    dbStatus = 'error';
  }

  res.json({
    status: 'OK',
    timestamp: new Date().toISOString(),
    database: dbStatus,
    geminiApiConfigured: !!GEMINI_API_KEY && GEMINI_API_KEY !== 'your-gemini-api-key-here',
    googleSearchConfigured: !!process.env.GOOGLE_SEARCH_API_KEY && !!process.env.GOOGLE_CX,
    orchestrator: 'active',
    agents: ['strategy', 'copywriting', 'image', 'marketResearch', 'mediaPlanning'],
    workflow: 'sequential_with_feedback'
  });
});

app.get('/api/stats', async (req, res) => {
  try {
    const totalSessions = await ChatSession.countDocuments({ isActive: true });
    const totalMessages = await ChatSession.aggregate([
      { $match: { isActive: true } },
      { $project: { messageCount: { $size: "$messages" } } },
      { $group: { _id: null, total: { $sum: "$messageCount" } } }
    ]);

    const recentSessions = await ChatSession.countDocuments({
      isActive: true,
      createdAt: { $gte: new Date(Date.now() - 24 * 60 * 60 * 1000) }
    });

    const strategySessions = await ChatSession.countDocuments({
      isActive: true,
      campaignStrategy: { $exists: true, $ne: null }
    });

    const contentSessions = await ChatSession.countDocuments({
      isActive: true,
      campaignContent: { $exists: true, $ne: null }
    });

    const visualSessions = await ChatSession.countDocuments({
      isActive: true,
      visualConcept: { $exists: true, $ne: null }
    });

    const researchSessions = await ChatSession.countDocuments({
      isActive: true,
      marketResearch: { $exists: true, $ne: null }
    });

    const mediaPlanSessions = await ChatSession.countDocuments({
      isActive: true,
      mediaPlan: { $exists: true, $ne: null }
    });

    res.json({
      totalSessions,
      totalMessages: totalMessages[0]?.total || 0,
      recentSessions,
      strategySessions,
      contentSessions,
      visualSessions,
      researchSessions,
      mediaPlanSessions,
      timestamp: new Date().toISOString()
    });

  } catch (error) {
    console.error('Error fetching stats:', error);
    res.status(500).json({
      error: 'Failed to fetch statistics',
      details: error.message
    });
  }
});

app.use((error, req, res, next) => {
  if (error instanceof multer.MulterError) {
    if (error.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({
        error: 'File too large',
        details: 'File size exceeds 10MB limit'
      });
    }
  }
  
  console.error('Unhandled error:', error);
  res.status(500).json({
    error: 'Internal server error',
    details: error.message
  });
});

process.on('SIGINT', async () => {
  console.log('\nGracefully shutting down...');
  try {
    await mongoose.connection.close();
    console.log('MongoDB connection closed.');
    process.exit(0);
  } catch (error) {
    console.error('Error during shutdown:', error);
    process.exit(1);
  }
});

app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
  console.log('\n╔════════════════════════════════════════════════════════╗');
  console.log('║         RELATUS.AI - CAMPAIGN ORCHESTRATOR            ║');
  console.log('╚════════════════════════════════════════════════════════╝\n');
  console.log('Available Endpoints:');
  console.log(`   POST /api/chat                        - Full Campaign Generation`);
  console.log(`   POST /api/feedback                    - Handle feedback on steps`);
  console.log(`   PUT  /api/messages/:id/edit           - Edit message`);
  console.log(`   GET  /api/sessions                    - Get all chat sessions`);
  console.log(`   GET  /api/sessions/:id                - Get specific session`);
  console.log(`   GET  /api/sessions/:id/strategy       - Get campaign strategy`);
  console.log(`   GET  /api/sessions/:id/mediaplan      - Get media plan`);
  console.log(`   DELETE /api/sessions/:id              - Delete session`);
  console.log(`   GET  /api/stats                       - Get statistics`);
  console.log(`   GET  /api/health                      - Health check`);
  console.log('');
  
  if (!GEMINI_API_KEY || GEMINI_API_KEY === 'your-gemini-api-key-here') {
    console.log('⚠ WARNING: GEMINI_API_KEY not configured!');
    console.log('   Set your API key in .env file');
  } else {
    console.log('✓ Gemini API configured');
  }

  if (!process.env.GOOGLE_SEARCH_API_KEY || !process.env.GOOGLE_CX) {
    console.log('⚠ WARNING: Google Custom Search not fully configured!');
    console.log('   Set GOOGLE_SEARCH_API_KEY and GOOGLE_CX in .env file');
  } else {
    console.log('✓ Google Custom Search API configured');
  }

  if (!process.env.MONGODB_URI) {
    console.log('ℹ Using default MongoDB: localhost:27017/chatbot');
  } else {
    console.log('✓ MongoDB URI configured');
  }
  
  console.log('\nCampaign Workflow with Feedback Loop:');
  console.log('   1. Strategy Agent - Generates campaign strategy → FEEDBACK');
  console.log('   2. Market Research Agent - Discovers influencers');
  console.log('   3. Copywriting Agent - Creates copy using strategy → FEEDBACK');
  console.log('   4. Image Agent - Generates visual using strategy & copy → FEEDBACK');
  console.log('   5. Media Planning Agent - Creates posting schedule & calendar');
  console.log('   6. Complete package delivered with all components\n');
});