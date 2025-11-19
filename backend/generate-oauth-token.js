const { google } = require('googleapis');
const http = require('http');
const fs = require('fs');
const path = require('path');
const url = require('url');

const SCOPES = ['https://www.googleapis.com/auth/youtube.upload'];
const TOKEN_PATH = path.join(__dirname, 'oauth-credentials.json');
const CLIENT_SECRET_PATH = path.join(__dirname, 'client_secret.json');

// Load credentials
const credentials = JSON.parse(fs.readFileSync(CLIENT_SECRET_PATH));
const { client_secret, client_id, redirect_uris } = credentials.installed || credentials.web;

// Use the first redirect URI from credentials
const redirectUri = redirect_uris[0];

// Extract port from redirect URI
const parsedUrl = new URL(redirectUri);
const port = parsedUrl.port || (parsedUrl.protocol === 'https:' ? 443 : 80);

console.log(`📍 Using redirect URI: ${redirectUri}`);
console.log(`📍 Extracted port: ${port}`);

const oAuth2Client = new google.auth.OAuth2(
  client_id,
  client_secret,
  redirectUri
);

// Generate auth URL
const authUrl = oAuth2Client.generateAuthUrl({
  access_type: 'offline',
  scope: SCOPES,
  prompt: 'consent'
});

// Prevent uncaught exceptions from crashing
process.on('uncaughtException', (err) => {
  console.error('❌ UNCAUGHT EXCEPTION:', err);
  console.error('Server is still running...');
});

process.on('unhandledRejection', (err) => {
  console.error('❌ UNHANDLED REJECTION:', err);
  console.error('Server is still running...');
});

const server = http.createServer((req, res) => {
  console.log(`\n📥 [${new Date().toISOString()}] Received request: ${req.url}`);
  
  let code = null;
  
  // Try parsing as query parameter first (?code=...)
  const parsedUrl = url.parse(req.url, true);
  code = parsedUrl.query.code;
  
  // If not found, check if it's in the path (/code=...)
  if (!code && req.url.includes('code=')) {
    const match = req.url.match(/code=([^&]+)/);
    if (match) {
      code = match[1];
      console.log('🔍 Found code in path (malformed URL)');
    }
  }
  
  console.log(`🔍 Extracted code: ${code ? code.substring(0, 20) + '...' : 'NONE'}`);

  if (code) {
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end('<h1>✅ Authorization successful!</h1><p>You can close this window.</p>');

    console.log('🔄 Exchanging code for token...');

    oAuth2Client.getToken(code, (err, token) => {
      if (err) {
        console.error('❌ Error retrieving access token:', err);
        console.error('Server will stay running. Try the auth flow again.');
        return;
      }

      const fullCredentials = {
        client_id,
        client_secret,
        redirect_uris,
        access_token: token.access_token,
        refresh_token: token.refresh_token,
        token_type: token.token_type,
        expiry_date: token.expiry_date,
      };

      fs.writeFileSync(TOKEN_PATH, JSON.stringify(fullCredentials, null, 2));
      console.log('\n✅ Token stored successfully at:', TOKEN_PATH);
      console.log('\n✅ AUTHENTICATION COMPLETE!');
      
      setTimeout(() => {
        server.close(() => {
          console.log('\n🛑 Server closed');
          process.exit(0);
        });
      }, 1000);
    });
  } else if (req.url !== '/favicon.ico') {
    res.writeHead(400, { 'Content-Type': 'text/html' });
    res.end('<h1>❌ No authorization code found</h1><p>The URL had no code parameter.</p>');
    console.log('⚠️  No code found in URL');
  } else {
    res.writeHead(404, { 'Content-Type': 'text/html' });
    res.end('Not found');
  }
});

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`\n❌ Port ${port} is already in use!`);
    console.error(`   Run this to find what's using it: netstat -ano | findstr :${port}`);
  } else {
    console.error('❌ Server error:', err);
  }
  process.exit(1);
});

server.on('listening', () => {
  console.log(`\n✅ Server is RUNNING and listening on ${redirectUri}`);
  console.log(`✅ Server timestamp: ${new Date().toISOString()}`);
  console.log('\n🔑 Open this URL in your browser:\n');
  console.log(authUrl);
  console.log('\n⏳ Waiting for authentication callback...');
  console.log('📌 KEEP THIS TERMINAL OPEN - Do not close it!\n');
});

// Keep alive heartbeat
setInterval(() => {
  console.log(`💓 Server heartbeat: Still running at ${new Date().toISOString()}`);
}, 30000);

server.listen(port);