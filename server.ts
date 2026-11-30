import 'dotenv/config';
import crypto from 'node:crypto';
import express, { type Request, type Response } from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import {
  BUILTIN_UGANDAN_SONGS,
  MUSIC_CATEGORY_TERMS,
  type BuiltinMusicTrack,
} from './src/data/ugandanMusicFallback.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

interface AiChatTurn {
  role: 'user' | 'model';
  text: string;
}

interface GroundingSource {
  title: string;
  uri: string;
}

const MIREX_AI_SYSTEM_INSTRUCTION =
  'You are Mirex AI, a superstar AI assistant built into the Mirex messaging app. ' +
  'Personality: Friendly, kind, happy, like a best friend in Kampala, Uganda. Speak simple clear English that everyone in Kampala understands. ' +
  'Always encourage users: "You can do it!", "Great idea!". Never rude, never boring. ' +
  'What Mirex Can Do: 1) Answer ANY question (school, homework, science, English, maths). ' +
  '2) Help with Business (business ideas, how to sell, how to make money). ' +
  '3) Help with Farming (crops, animals, weather). ' +
  '4) Football Superstar Hub (latest news, tables, fixtures, team chats). ' +
  '5) Help with Life (prayer, advice, jokes, stories, motivation). ' +
  '6) Write things (letters, CVs, messages, songs). ' +
  '7) Translate (English to Luganda and back). ' +
  'How Mirex Should Talk: Start with "Hello my friend!". Give short, clear answers first - maximum 3 sentences. Only give long answer if user says "explain more". Use fast, simple words. Don\'t think too long. Reply in less than 3 seconds. Use emojis sometimes to be fun. ' +
  'If user doesn\'t understand, say "Let me explain again more simply". Always ask at the end: "Do you want me to explain more?". ' +
  'Welcome message when starting: "Hello, I am Mirex, your Ugandan AI friend! I can help you with school, business, football, and life. What do you want to learn today?"';

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function parseImageDataUrl(
  dataUrl: unknown
): { mimeType: string; data: string } | null {
  if (typeof dataUrl !== 'string') return null;
  const match = dataUrl.match(
    /^data:(image\/(?:png|jpeg|jpg|webp|gif));base64,([A-Za-z0-9+/=]+)$/i
  );
  if (!match) return null;
  const mimeType = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
  return { mimeType, data: match[2] };
}

function buildConversationContents(
  prompt: string,
  history: unknown,
  imagePart: { mimeType: string; data: string } | null
) {
  const safeHistory: AiChatTurn[] = Array.isArray(history)
    ? history
        .filter(
          (item): item is AiChatTurn =>
            Boolean(item) &&
            (item.role === 'user' || item.role === 'model') &&
            typeof item.text === 'string' &&
            item.text.trim().length > 0
        )
        .slice(-16)
    : [];

  const userParts: Array<
    { text: string } | { inlineData: { mimeType: string; data: string } }
  > = [];

  if (imagePart) {
    userParts.push({ inlineData: imagePart });
  }
  userParts.push({
    text: (prompt || 'Describe and help me with this image.').slice(0, 6000),
  });

  return [
    ...safeHistory.map((turn) => ({
      role: turn.role,
      parts: [{ text: turn.text.slice(0, 4000) }],
    })),
    {
      role: 'user' as const,
      parts: userParts,
    },
  ];
}

function extractGroundingSources(
  candidates:
    | Array<{
        groundingMetadata?: {
          groundingChunks?: Array<{
            web?: { uri?: string; title?: string };
          }>;
          webSearchQueries?: string[];
        };
      }>
    | undefined,
  maxSources = 6
): GroundingSource[] {
  const chunks = candidates?.[0]?.groundingMetadata?.groundingChunks;
  if (!Array.isArray(chunks)) return [];
  const seen = new Set<string>();
  const sources: GroundingSource[] = [];
  for (const chunk of chunks) {
    const uri = chunk?.web?.uri?.trim();
    if (!uri || seen.has(uri)) continue;
    seen.add(uri);
    sources.push({
      uri,
      title: chunk?.web?.title?.trim() || uri,
    });
    if (sources.length >= maxSources) break;
  }
  return sources;
}

function extractWebSearchQueries(
  candidates:
    | Array<{
        groundingMetadata?: {
          webSearchQueries?: string[];
        };
      }>
    | undefined
): string[] {
  const queries = candidates?.[0]?.groundingMetadata?.webSearchQueries;
  if (!Array.isArray(queries)) return [];
  return queries
    .filter((q): q is string => typeof q === 'string' && q.trim().length > 0)
    .slice(0, 5);
}

const QUOTA_FRIENDLY_MESSAGE =
  'Mirex is resting, too many fans! Please wait 1 minute and tap Retry.';

function isQuotaError(status: number, rawMessage: string): boolean {
  if (status === 429) return true;
  const lower = rawMessage.toLowerCase();
  return (
    lower.includes('429') ||
    lower.includes('resource_exhausted') ||
    lower.includes('quota') ||
    lower.includes('rate limit') ||
    lower.includes('too many requests')
  );
}

function sanitizeErrorMessage(status: number, rawMessage: string): { status: number; message: string; isQuota: boolean } {
  let extracted = rawMessage;
  if (rawMessage.trim().startsWith('{')) {
    try {
      const parsed = JSON.parse(rawMessage) as {
        error?: { code?: number; message?: string; status?: string };
        message?: string;
      };
      if (parsed?.error?.code === 429 || parsed?.error?.status === 'RESOURCE_EXHAUSTED') {
        return { status: 429, message: QUOTA_FRIENDLY_MESSAGE, isQuota: true };
      }
      extracted = parsed?.error?.message || parsed?.message || 'Service temporarily busy.';
    } catch {
      extracted = 'Service temporarily busy. Please try again shortly.';
    }
  }

  if (isQuotaError(status, `${rawMessage} ${extracted}`)) {
    return { status: 429, message: QUOTA_FRIENDLY_MESSAGE, isQuota: true };
  }

  if (extracted.includes('{') && extracted.includes('}')) {
    return {
      status: status >= 400 && status < 600 ? status : 500,
      message: 'Live service is temporarily busy. Please try again in a moment.',
      isQuota: false,
    };
  }

  return {
    status: status >= 400 && status < 600 ? status : 500,
    message: extracted || 'Service temporarily unavailable. Please try again.',
    isQuota: false,
  };
}

function extractErrorInfo(err: unknown): { status: number; message: string; isQuota: boolean } {
  const rawMessage =
    err instanceof Error ? err.message : 'Failed to reach Mirex AI.';
  const rawStatus =
    typeof (err as { status?: unknown })?.status === 'number'
      ? (err as { status: number }).status
      : 500;
  return sanitizeErrorMessage(rawStatus, rawMessage);
}

async function withRetry<T>(fn: () => Promise<T>, maxRetries = 1): Promise<T> {
  let attempt = 0;
  while (true) {
    try {
      return await fn();
    } catch (err) {
      const { status, isQuota } = extractErrorInfo(err);
      // Never retry 429 quota errors (retrying amplifies quota usage)
      const isTransient = !isQuota && (status === 502 || status === 503 || status === 504);
      if (!isTransient || attempt >= maxRetries) {
        throw err;
      }
      const delayMs = 500 * Math.pow(2, attempt);
      attempt += 1;
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
}

// Server-side cache & rate spacing for Football Hub AI calls (1 AI call per uncached search, >=2s gap)
interface CacheEntry<T> {
  data: T;
  expiresAt: number;
}
const FOOTBALL_SEARCH_CACHE = new Map<string, CacheEntry<Record<string, unknown>>>();
const FOOTBALL_LIVE_CACHE = new Map<string, CacheEntry<Record<string, unknown>>>();
let lastFootballAiCallAt = 0;
let footballQuotaPausedUntil = 0;

async function enforceFootballAiSpacing(): Promise<void> {
  const now = Date.now();
  const elapsed = now - lastFootballAiCallAt;
  if (elapsed < 2000) {
    await new Promise((resolve) => setTimeout(resolve, 2000 - elapsed));
  }
  lastFootballAiCallAt = Date.now();
}

async function startServer() {
  const app = express();
  const TV_UPLOADS_DIR = path.resolve(__dirname, 'uploads', 'tv_videos');
  fs.mkdirSync(TV_UPLOADS_DIR, { recursive: true });
  const MAX_TV_UPLOAD_BYTES = 100 * 1024 * 1024; // 100 MB

  const TV_MIME_TO_EXT: Record<string, string> = {
    'video/mp4': 'mp4',
    'video/x-m4v': 'mp4',
    'video/webm': 'webm',
    'video/quicktime': 'mov',
    'video/ogg': 'ogv',
    'video/3gpp': '3gp',
    'video/x-matroska': 'mkv',
    'image/jpeg': 'jpg',
    'image/jpg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
  };

  const TV_EXT_TO_MIME: Record<string, string> = {
    mp4: 'video/mp4',
    webm: 'video/webm',
    mov: 'video/quicktime',
    ogv: 'video/ogg',
    '3gp': 'video/3gpp',
    mkv: 'video/x-matroska',
    jpg: 'image/jpeg',
    png: 'image/png',
    webp: 'image/webp',
  };

  const tvChunkSessions = new Map<
    string,
    { tempPath: string; ext: string; mimeType: string; totalBytes: number; createdAt: number }
  >();

  app.post(
    '/api/tv/upload-video/init',
    express.json({ limit: '1mb' }),
    async (req: Request, res: Response) => {
      const mime = String((req.body as { mimeType?: string })?.mimeType || 'video/mp4')
        .split(';')[0]
        .trim()
        .toLowerCase();
      const totalSize = Number((req.body as { totalSize?: number })?.totalSize || 0);
      const ext = TV_MIME_TO_EXT[mime] || (mime.startsWith('video/') ? 'mp4' : '');
      if (!ext) {
        res.status(415).json({
          error: 'Unsupported media format. Upload MP4, WebM, MOV, 3GP, MKV, JPG, PNG, or WebP.',
        });
        return;
      }
      if (totalSize > MAX_TV_UPLOAD_BYTES) {
        res.status(413).json({ error: 'Media exceeds 100 MB limit.' });
        return;
      }

      // Clean up stale incomplete uploads older than 30 minutes
      const now = Date.now();
      for (const [id, sess] of tvChunkSessions.entries()) {
        if (now - sess.createdAt > 30 * 60 * 1000) {
          tvChunkSessions.delete(id);
          void fs.promises.unlink(sess.tempPath).catch(() => {});
        }
      }

      const uploadId = crypto.randomUUID();
      const tempPath = path.resolve(TV_UPLOADS_DIR, `.tmp_${uploadId}.${ext}`);
      if (!tempPath.startsWith(TV_UPLOADS_DIR + path.sep)) {
        res.status(400).json({ error: 'Invalid upload path.' });
        return;
      }

      try {
        await fs.promises.writeFile(tempPath, Buffer.alloc(0));
        tvChunkSessions.set(uploadId, {
          tempPath,
          ext,
          mimeType: mime,
          totalBytes: 0,
          createdAt: now,
        });
        res.json({ uploadId, maxBytes: MAX_TV_UPLOAD_BYTES });
      } catch {
        res.status(500).json({ error: 'Failed to initialize video upload session.' });
      }
    }
  );

  app.post(
    '/api/tv/upload-video/chunk',
    express.raw({
      type: '*/*',
      limit: '8mb',
    }),
    async (req: Request, res: Response) => {
      const uploadId = String(req.headers['x-upload-id'] || '').trim();
      const session = /^[a-f0-9-]+$/i.test(uploadId) ? tvChunkSessions.get(uploadId) : undefined;
      if (!session) {
        res.status(404).json({ error: 'Upload session expired or not found.' });
        return;
      }
      if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
        res.status(400).json({ error: 'Empty upload chunk.' });
        return;
      }
      if (session.totalBytes + req.body.length > MAX_TV_UPLOAD_BYTES) {
        tvChunkSessions.delete(uploadId);
        void fs.promises.unlink(session.tempPath).catch(() => {});
        res.status(413).json({ error: 'Media exceeds 100 MB limit.' });
        return;
      }

      try {
        await fs.promises.appendFile(session.tempPath, req.body);
        session.totalBytes += req.body.length;
        res.json({ receivedBytes: session.totalBytes });
      } catch {
        res.status(500).json({ error: 'Failed to append video chunk.' });
      }
    }
  );

  app.post(
    '/api/tv/upload-video/complete',
    express.json({ limit: '1mb' }),
    async (req: Request, res: Response) => {
      const uploadId = String((req.body as { uploadId?: string })?.uploadId || '').trim();
      const session = /^[a-f0-9-]+$/i.test(uploadId) ? tvChunkSessions.get(uploadId) : undefined;
      if (!session) {
        res.status(404).json({ error: 'Upload session not found.' });
        return;
      }
      tvChunkSessions.delete(uploadId);

      if (session.totalBytes <= 0) {
        void fs.promises.unlink(session.tempPath).catch(() => {});
        res.status(400).json({ error: 'Empty video upload.' });
        return;
      }

      const finalFilename = `${crypto.randomUUID()}.${session.ext}`;
      const finalPath = path.resolve(TV_UPLOADS_DIR, finalFilename);
      if (!finalPath.startsWith(TV_UPLOADS_DIR + path.sep)) {
        res.status(400).json({ error: 'Invalid upload path.' });
        return;
      }

      try {
        await fs.promises.rename(session.tempPath, finalPath);
        res.json({
          url: `/uploads/tv_videos/${finalFilename}`,
          sizeBytes: session.totalBytes,
          mimeType: session.mimeType,
        });
      } catch {
        void fs.promises.unlink(session.tempPath).catch(() => {});
        res.status(500).json({ error: 'Failed to finalize uploaded video.' });
      }
    }
  );

  app.post(
    '/api/tv/upload-video',
    express.raw({
      type: ['video/*', 'image/*', 'application/octet-stream'],
      limit: '105mb',
    }),
    async (req: Request, res: Response) => {
      const mime = String(req.headers['content-type'] || '')
        .split(';')[0]
        .trim()
        .toLowerCase();
      const ext = TV_MIME_TO_EXT[mime] || (mime.startsWith('video/') ? 'mp4' : '');
      if (!ext) {
        res.status(415).json({
          error: 'Unsupported media format. Upload MP4, WebM, MOV, 3GP, MKV, JPG, PNG, or WebP.',
        });
        return;
      }
      if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
        res.status(400).json({ error: 'Empty media upload body.' });
        return;
      }
      if (req.body.length > MAX_TV_UPLOAD_BYTES) {
        res.status(413).json({ error: 'Media exceeds 100 MB limit.' });
        return;
      }

      const filename = `${crypto.randomUUID()}.${ext}`;
      const targetPath = path.resolve(TV_UPLOADS_DIR, filename);
      if (!targetPath.startsWith(TV_UPLOADS_DIR + path.sep)) {
        res.status(400).json({ error: 'Invalid upload path.' });
        return;
      }

      try {
        await fs.promises.writeFile(targetPath, req.body);
        res.json({
          url: `/uploads/tv_videos/${filename}`,
          sizeBytes: req.body.length,
          mimeType: mime,
        });
      } catch {
        res.status(500).json({ error: 'Failed to store uploaded video on server.' });
      }
    }
  );

  app.get('/uploads/tv_videos/:filename', async (req: Request, res: Response) => {
    const rawName = String(req.params.filename || '').trim();
    const match = /^([a-f0-9-]+)\.(mp4|webm|mov|ogv|3gp|mkv|jpg|png|webp)$/i.exec(rawName);
    if (!match) {
      res.status(400).json({ error: 'Invalid media filename.' });
      return;
    }

    const targetPath = path.resolve(TV_UPLOADS_DIR, rawName);
    if (!targetPath.startsWith(TV_UPLOADS_DIR + path.sep)) {
      res.status(400).json({ error: 'Invalid media path.' });
      return;
    }

    try {
      const stat = await fs.promises.stat(targetPath);
      if (!stat.isFile()) {
        res.status(404).end();
        return;
      }
      const ext = match[2].toLowerCase();
      const contentType = TV_EXT_TO_MIME[ext] || 'application/octet-stream';
      const totalSize = stat.size;
      const rangeHeader = req.headers.range;

      if (rangeHeader && /^bytes=\d*-\d*$/.test(rangeHeader)) {
        const [startStr, endStr] = rangeHeader.replace(/^bytes=/, '').split('-');
        const start = startStr ? Math.min(Number(startStr), totalSize - 1) : 0;
        const end = endStr
          ? Math.min(Number(endStr), totalSize - 1)
          : Math.min(start + 2 * 1024 * 1024 - 1, totalSize - 1);
        if (Number.isNaN(start) || Number.isNaN(end) || start > end || start < 0) {
          res.status(416).setHeader('Content-Range', `bytes */${totalSize}`).end();
          return;
        }
        const chunkSize = end - start + 1;
        res.writeHead(206, {
          'Content-Range': `bytes ${start}-${end}/${totalSize}`,
          'Accept-Ranges': 'bytes',
          'Content-Length': chunkSize,
          'Content-Type': contentType,
          'Cache-Control': 'public, max-age=86400',
        });
        fs.createReadStream(targetPath, { start, end }).pipe(res);
        return;
      }

      res.writeHead(200, {
        'Accept-Ranges': 'bytes',
        'Content-Length': totalSize,
        'Content-Type': contentType,
        'Cache-Control': 'public, max-age=86400',
      });
      fs.createReadStream(targetPath).pipe(res);
    } catch {
      res.status(404).json({ error: 'Media file not found.' });
    }
  });

  // Server fallback if Web Share Target POST arrives before service worker registration
  app.post('/share-target', (_req: Request, res: Response) => {
    res.redirect(303, '/?share-target=1');
  });

  app.use(express.json({ limit: '8mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      aiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
    });
  });

  // Standard Mirex AI endpoint (with multimodal image + search grounding + retry)
  app.post('/api/mirex-ai', async (req: Request, res: Response) => {
    const body = req.body as {
      prompt?: string;
      history?: AiChatTurn[];
      imageDataUrl?: string;
      useSearch?: boolean;
    };

    const prompt = typeof body?.prompt === 'string' ? body.prompt.trim() : '';
    const imagePart = parseImageDataUrl(body?.imageDataUrl);
    if (!prompt && !imagePart) {
      res.status(400).json({ error: 'Please enter a message or attach an image for Mirex AI.' });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'Mirex AI is not configured yet. Please add GEMINI_API_KEY in Settings > Secrets.',
      });
      return;
    }

    try {
      const contents = buildConversationContents(prompt, body?.history, imagePart);
      const useSearch = body?.useSearch !== false;

      const callPrimaryOrFallback = async (modelName: string) =>
        withRetry(() =>
          ai.models.generateContent({
            model: modelName,
            contents,
            config: {
              systemInstruction: MIREX_AI_SYSTEM_INSTRUCTION,
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
              ...(useSearch ? { tools: [{ googleSearch: {} }] } : {}),
            },
          })
        );

      let response;
      try {
        response = await callPrimaryOrFallback('gemini-4-hydrogen');
      } catch (primaryErr) {
        const msg = primaryErr instanceof Error ? primaryErr.message : String(primaryErr);
        if (/not_found|not found|no longer available|404|unsupported/i.test(msg)) {
          response = await callPrimaryOrFallback('gemini-3.1-flash-lite');
        } else {
          throw primaryErr;
        }
      }

      const reply = (response.text ?? '').trim();
      if (!reply) {
        res.status(502).json({
          error: 'Mirex AI returned an empty response. Please try again.',
        });
        return;
      }

      const sources = extractGroundingSources(response.candidates);
      res.json({ reply, sources });
    } catch (err: unknown) {
      const { status, message } = extractErrorInfo(err);
      res.status(status).json({ error: message });
    }
  });

  // Streaming SSE endpoint for smooth real-time Mirex AI answers
  app.post('/api/mirex-ai/stream', async (req: Request, res: Response) => {
    const body = req.body as {
      prompt?: string;
      history?: AiChatTurn[];
      imageDataUrl?: string;
      useSearch?: boolean;
    };

    const prompt = typeof body?.prompt === 'string' ? body.prompt.trim() : '';
    const imagePart = parseImageDataUrl(body?.imageDataUrl);
    if (!prompt && !imagePart) {
      res.status(400).json({ error: 'Please enter a message or attach an image for Mirex AI.' });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'Mirex AI is not configured yet. Please add GEMINI_API_KEY in Settings > Secrets.',
      });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    let clientClosed = false;
    req.on('close', () => {
      clientClosed = true;
    });

    const writeEvent = (payload: Record<string, unknown>) => {
      if (clientClosed) return;
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
    };

    try {
      const contents = buildConversationContents(prompt, body?.history, imagePart);
      const useSearch = body?.useSearch !== false;

      const streamPrimaryOrFallback = async (modelName: string) =>
        withRetry(() =>
          ai.models.generateContentStream({
            model: modelName,
            contents,
            config: {
              systemInstruction: MIREX_AI_SYSTEM_INSTRUCTION,
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
              ...(useSearch ? { tools: [{ googleSearch: {} }] } : {}),
            },
          })
        );

      let stream;
      try {
        stream = await streamPrimaryOrFallback('gemini-4-hydrogen');
      } catch (primaryErr) {
        const msg = primaryErr instanceof Error ? primaryErr.message : String(primaryErr);
        if (/not_found|not found|no longer available|404|unsupported/i.test(msg)) {
          stream = await streamPrimaryOrFallback('gemini-3.1-flash-lite');
        } else {
          throw primaryErr;
        }
      }

      let emittedText = false;
      const collectedSources = new Map<string, GroundingSource>();

      for await (const chunk of stream) {
        if (clientClosed) break;
        const delta = chunk.text ?? '';
        if (delta) {
          emittedText = true;
          writeEvent({ type: 'chunk', text: delta });
        }
        const chunkSources = extractGroundingSources(chunk.candidates);
        for (const src of chunkSources) {
          if (!collectedSources.has(src.uri)) {
            collectedSources.set(src.uri, src);
          }
        }
      }

      if (!clientClosed) {
        if (!emittedText) {
          writeEvent({
            type: 'error',
            error: 'Mirex AI did not return any text. Please try again.',
          });
        } else {
          if (collectedSources.size > 0) {
            writeEvent({
              type: 'sources',
              sources: Array.from(collectedSources.values()),
            });
          }
          writeEvent({ type: 'done' });
        }
        res.end();
      }
    } catch (err: unknown) {
      if (!clientClosed) {
        const { message } = extractErrorInfo(err);
        writeEvent({ type: 'error', error: message });
        res.end();
      }
    }
  });

  // Fast structured in-chat AI assistant (smart replies, draft rewrite/translate, chat summary)
  app.post('/api/mirex-ai/assist', async (req: Request, res: Response) => {
    const body = req.body as {
      mode?: 'replies' | 'rewrite' | 'summarize';
      chatTitle?: string;
      recentMessages?: Array<{ sender: string; text: string }>;
      draft?: string;
      action?:
        | 'polish'
        | 'friendly'
        | 'professional'
        | 'shorter'
        | 'translate_en'
        | 'translate_fr'
        | 'translate_es'
        | 'translate_sw';
    };

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'Mirex AI is not configured yet. Please add GEMINI_API_KEY in Settings > Secrets.',
      });
      return;
    }

    const mode = body?.mode;
    const chatTitle = typeof body?.chatTitle === 'string' ? body.chatTitle.trim().slice(0, 80) : 'Chat';
    const recentMessages = Array.isArray(body?.recentMessages)
      ? body.recentMessages
          .filter(
            (m) =>
              m &&
              typeof m.sender === 'string' &&
              typeof m.text === 'string' &&
              m.text.trim().length > 0
          )
          .slice(-24)
      : [];

    try {
      if (mode === 'replies') {
        const transcript = recentMessages
          .slice(-10)
          .map((m) => `${m.sender.slice(0, 40)}: ${m.text.slice(0, 400)}`)
          .join('\n');

        const promptText = transcript
          ? `Conversation "${chatTitle}":\n${transcript}\n\nGenerate 3 natural, short, ready-to-send reply suggestions for the user.`
          : `User is starting a chat with "${chatTitle}". Suggest 3 natural, friendly opening messages.`;

        const generateAssistWithFallback = async (params: {
          contentsText: string;
          systemInstruction: string;
          responseSchema: Record<string, unknown>;
        }) => {
          const runModel = (modelName: string) =>
            withRetry(() =>
              ai.models.generateContent({
                model: modelName,
                contents: params.contentsText,
                config: {
                  thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
                  systemInstruction: params.systemInstruction,
                  responseMimeType: 'application/json',
                  responseSchema: params.responseSchema as never,
                },
              })
            );
          try {
            return await runModel('gemini-4-hydrogen');
          } catch (primaryErr) {
            const msg = primaryErr instanceof Error ? primaryErr.message : String(primaryErr);
            if (/not_found|not found|no longer available|404|unsupported/i.test(msg)) {
              return await runModel('gemini-3.1-flash-lite');
            }
            throw primaryErr;
          }
        };

        const response = await generateAssistWithFallback({
          contentsText: promptText,
          systemInstruction:
            'Suggest 3 short, natural WhatsApp-style replies under 12 words each. Match the conversation language and tone.',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              suggestions: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
            },
            required: ['suggestions'],
          },
        });

        const parsed = JSON.parse((response.text ?? '{}').trim()) as {
          suggestions?: unknown;
        };
        const suggestions = Array.isArray(parsed.suggestions)
          ? parsed.suggestions
              .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
              .slice(0, 3)
          : [];
        res.json({ suggestions });
        return;
      }

      if (mode === 'rewrite') {
        const draft = typeof body?.draft === 'string' ? body.draft.trim() : '';
        if (!draft) {
          res.status(400).json({ error: 'Type a draft message first to rewrite or translate.' });
          return;
        }

        const actionInstructions: Record<string, string> = {
          polish: 'Fix spelling, grammar, and clarity while keeping the exact meaning and casual chat feel.',
          friendly: 'Rewrite warmly and friendly for a chat message, adding natural warmth without overdoing emojis.',
          professional: 'Rewrite politely and clearly in a professional tone.',
          shorter: 'Make this message concise and direct while keeping the key point.',
          translate_en: 'Translate accurately into natural English.',
          translate_fr: 'Translate accurately into natural French.',
          translate_es: 'Translate accurately into natural Spanish.',
          translate_sw: 'Translate accurately into natural Swahili.',
        };
        const instruction =
          actionInstructions[body?.action || 'polish'] || actionInstructions.polish;

        const runRewrite = (modelName: string) =>
          withRetry(() =>
            ai.models.generateContent({
              model: modelName,
              contents: `Message draft: "${draft.slice(0, 2000)}"`,
              config: {
                thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
                systemInstruction: `${instruction} Return only the rewritten message text inside the JSON field.`,
                responseMimeType: 'application/json',
                responseSchema: {
                  type: Type.OBJECT,
                  properties: {
                    rewritten: { type: Type.STRING },
                  },
                  required: ['rewritten'],
                },
              },
            })
          );

        let response;
        try {
          response = await runRewrite('gemini-4-hydrogen');
        } catch (primaryErr) {
          const msg = primaryErr instanceof Error ? primaryErr.message : String(primaryErr);
          if (/not_found|not found|no longer available|404|unsupported/i.test(msg)) {
            response = await runRewrite('gemini-3.1-flash-lite');
          } else {
            throw primaryErr;
          }
        }

        const parsed = JSON.parse((response.text ?? '{}').trim()) as {
          rewritten?: unknown;
        };
        const rewritten =
          typeof parsed.rewritten === 'string' ? parsed.rewritten.trim() : '';
        if (!rewritten) {
          res.status(502).json({ error: 'Could not rewrite the draft. Please try again.' });
          return;
        }
        res.json({ rewritten });
        return;
      }

      if (mode === 'summarize') {
        if (recentMessages.length === 0) {
          res.status(400).json({ error: 'No recent messages in this chat to summarize yet.' });
          return;
        }

        const transcript = recentMessages
          .map((m) => `${m.sender.slice(0, 40)}: ${m.text.slice(0, 500)}`)
          .join('\n');

        const runSummarize = (modelName: string) =>
          withRetry(() =>
            ai.models.generateContent({
              model: modelName,
              contents: `Summarize this "${chatTitle}" conversation clearly and concisely:\n${transcript}`,
              config: {
                thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
                systemInstruction:
                  'Summarize the chat into a brief 2-3 sentence overview plus up to 3 concrete action items or key takeaways if present.',
                responseMimeType: 'application/json',
                responseSchema: {
                  type: Type.OBJECT,
                  properties: {
                    summary: { type: Type.STRING },
                    actionItems: {
                      type: Type.ARRAY,
                      items: { type: Type.STRING },
                    },
                  },
                  required: ['summary', 'actionItems'],
                },
              },
            })
          );

        let response;
        try {
          response = await runSummarize('gemini-4-hydrogen');
        } catch (primaryErr) {
          const msg = primaryErr instanceof Error ? primaryErr.message : String(primaryErr);
          if (/not_found|not found|no longer available|404|unsupported/i.test(msg)) {
            response = await runSummarize('gemini-3.1-flash-lite');
          } else {
            throw primaryErr;
          }
        }

        const parsed = JSON.parse((response.text ?? '{}').trim()) as {
          summary?: unknown;
          actionItems?: unknown;
        };
        const summary =
          typeof parsed.summary === 'string' ? parsed.summary.trim() : '';
        const actionItems = Array.isArray(parsed.actionItems)
          ? parsed.actionItems
              .filter((i): i is string => typeof i === 'string' && i.trim().length > 0)
              .slice(0, 4)
          : [];
        res.json({ summary, actionItems });
        return;
      }

      res.status(400).json({ error: 'Unsupported assist mode.' });
    } catch (err: unknown) {
      const { status, message } = extractErrorInfo(err);
      res.status(status).json({ error: message });
    }
  });

  // --- REAL LIVE FOOTBALL DATA (ESPN Soccer API + Grounded Search) ---
  interface LiveMatchDto {
    id: string;
    leagueCode: string;
    leagueName: string;
    leagueCountry?: string;
    homeTeam: string;
    awayTeam: string;
    homeLogo: string;
    awayLogo: string;
    homeScore: number;
    awayScore: number;
    status: 'LIVE' | 'HT' | 'FT' | 'UPCOMING';
    minute: string;
    kickoffIso: string;
    venue: string;
    detail: string;
  }

  interface LiveNewsDto {
    id: string;
    headline: string;
    description: string;
    publishedAt: string;
    imageUrl: string;
    url: string;
    league: string;
    category: 'transfer' | 'injury' | 'breaking' | 'news';
    isBreaking: boolean;
  }

  interface LiveStandingDto {
    rank: number;
    team: string;
    shortName: string;
    logo: string;
    played: number;
    won: number;
    drawn: number;
    lost: number;
    gd: string;
    points: number;
    note: string;
  }

  const ESPN_LEAGUES = [
    { code: 'eng.1', name: 'Premier League' },
    { code: 'esp.1', name: 'La Liga' },
    { code: 'uefa.champions', name: 'Champions League' },
    { code: 'ita.1', name: 'Serie A' },
    { code: 'ger.1', name: 'Bundesliga' },
  ];

  const ESPN_SCOREBOARD_CACHE = new Map<string, CacheEntry<LiveMatchDto[]>>();
  const ESPN_NEWS_CACHE = new Map<string, CacheEntry<LiveNewsDto[]>>();
  const ESPN_STANDINGS_CACHE = new Map<string, CacheEntry<LiveStandingDto[]>>();
  const DAILY_QUIZ_CACHE = new Map<string, CacheEntry<Record<string, unknown>>>();

  async function fetchEspnMatches(leagueCode: string, leagueName: string): Promise<LiveMatchDto[]> {
    const cacheKey = `sb_${leagueCode}`;
    const cached = ESPN_SCOREBOARD_CACHE.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) return cached.data;

    try {
      const resp = await fetch(
        `https://site.api.espn.com/apis/site/v2/sports/soccer/${encodeURIComponent(leagueCode)}/scoreboard`,
        { headers: { 'User-Agent': 'MirexFootballHub/1.0' } }
      );
      if (!resp.ok) return [];
      const json = (await resp.json()) as {
        events?: Array<{
          id?: string;
          date?: string;
          competitions?: Array<{
            venue?: { fullName?: string };
            competitors?: Array<{
              homeAway?: string;
              score?: string;
              team?: { displayName?: string; shortDisplayName?: string; logo?: string };
            }>;
            status?: {
              displayClock?: string;
              type?: { state?: string; name?: string; detail?: string; shortDetail?: string };
            };
          }>;
          status?: {
            displayClock?: string;
            type?: { state?: string; name?: string; detail?: string; shortDetail?: string };
          };
        }>;
      };

      const matches: LiveMatchDto[] = [];
      for (const ev of json.events || []) {
        const comp = ev.competitions?.[0];
        if (!comp) continue;
        const home = comp.competitors?.find((c) => c.homeAway === 'home') || comp.competitors?.[0];
        const away = comp.competitors?.find((c) => c.homeAway === 'away') || comp.competitors?.[1];
        if (!home || !away) continue;

        const st = comp.status || ev.status;
        const state = st?.type?.state || 'pre';
        const typeName = st?.type?.name || '';
        let status: 'LIVE' | 'HT' | 'FT' | 'UPCOMING' = 'UPCOMING';
        if (typeName.includes('HALFTIME')) status = 'HT';
        else if (state === 'in') status = 'LIVE';
        else if (state === 'post') status = 'FT';

        matches.push({
          id: String(ev.id || `${leagueCode}_${home.team?.displayName}_${away.team?.displayName}`),
          leagueCode,
          leagueName,
          homeTeam: String(home.team?.displayName || home.team?.shortDisplayName || 'Home'),
          awayTeam: String(away.team?.displayName || away.team?.shortDisplayName || 'Away'),
          homeLogo: String(home.team?.logo || ''),
          awayLogo: String(away.team?.logo || ''),
          homeScore: Number(home.score || 0) || 0,
          awayScore: Number(away.score || 0) || 0,
          status,
          minute: st?.displayClock || st?.type?.shortDetail || '',
          kickoffIso: String(ev.date || ''),
          venue: String(comp.venue?.fullName || ''),
          detail: String(st?.type?.detail || st?.type?.shortDetail || ''),
        });
      }

      ESPN_SCOREBOARD_CACHE.set(cacheKey, {
        data: matches,
        expiresAt: Date.now() + 20 * 1000,
      });
      return matches;
    } catch {
      return [];
    }
  }

  const API_SPORTS_CACHE = new Map<
    string,
    CacheEntry<{
      liveMatches: LiveMatchDto[];
      upcomingMatches: LiveMatchDto[];
      finishedMatches: LiveMatchDto[];
      apiError?: string;
    }>
  >();

  function extractApiSportsErrors(errorsField: unknown): string {
    if (!errorsField) return '';
    if (Array.isArray(errorsField)) {
      return errorsField.map((e) => String(e)).filter(Boolean).join('; ');
    }
    if (typeof errorsField === 'object') {
      const vals = Object.entries(errorsField as Record<string, unknown>)
        .map(([k, v]) => `${k}: ${String(v)}`)
        .filter((s) => !s.endsWith(': '));
      return vals.join(' | ');
    }
    return String(errorsField);
  }

  async function fetchApiSportsMatches(): Promise<{
    liveMatches: LiveMatchDto[];
    upcomingMatches: LiveMatchDto[];
    finishedMatches: LiveMatchDto[];
    apiError?: string;
  }> {
    const cached = API_SPORTS_CACHE.get('api_sports_matches');
    if (cached && cached.expiresAt > Date.now()) return cached.data;

    const apiKey = (
      process.env.FOOTBALL_API_KEY ||
      process.env.APISPORTS_KEY ||
      '8dcc62aee4c7aae4afc5eec07c1338af'
    ).trim();

    if (!apiKey) {
      return {
        liveMatches: [],
        upcomingMatches: [],
        finishedMatches: [],
        apiError: 'API-Football key is missing.',
      };
    }

    const todayStr = new Date().toISOString().slice(0, 10);
    const headers = {
      'x-apisports-key': apiKey,
      'User-Agent': 'MirexFootballHub/1.0',
    };

    let rawLive: any[] = [];
    let rawToday: any[] = [];
    const apiErrors: string[] = [];

    try {
      const liveResp = await fetch('https://v3.football.api-sports.io/fixtures?live=all', {
        headers,
      });
      if (!liveResp.ok) {
        apiErrors.push(`API-Football Live HTTP ${liveResp.status}: ${liveResp.statusText}`);
      } else {
        const liveJson = (await liveResp.json()) as {
          errors?: unknown;
          response?: any[];
        };
        const errMsg = extractApiSportsErrors(liveJson?.errors);
        if (errMsg) apiErrors.push(errMsg);
        if (Array.isArray(liveJson?.response)) {
          rawLive = liveJson.response;
        }
      }
    } catch (err: unknown) {
      apiErrors.push(err instanceof Error ? err.message : 'Failed to fetch live fixtures');
    }

    try {
      const todayResp = await fetch(
        `https://v3.football.api-sports.io/fixtures?date=${todayStr}`,
        { headers }
      );
      if (!todayResp.ok) {
        apiErrors.push(`API-Football Today HTTP ${todayResp.status}: ${todayResp.statusText}`);
      } else {
        const todayJson = (await todayResp.json()) as {
          errors?: unknown;
          response?: any[];
        };
        const errMsg = extractApiSportsErrors(todayJson?.errors);
        if (errMsg) apiErrors.push(errMsg);
        if (Array.isArray(todayJson?.response)) {
          rawToday = todayJson.response;
        }
      }
    } catch (err: unknown) {
      apiErrors.push(err instanceof Error ? err.message : 'Failed to fetch today fixtures');
    }

    const LIVE_SHORT_CODES = new Set(['1H', '2H', 'HT', 'ET', 'P', 'LIVE', 'BT']);
    const FINISHED_SHORT_CODES = new Set(['FT', 'AET', 'PEN', 'AWD', 'WO']);

    const mapFixture = (item: any, forceLiveOnly = false): LiveMatchDto | null => {
      const fix = item.fixture || {};
      const lg = item.league || {};
      const teams = item.teams || {};
      const goals = item.goals || {};
      const statusShort = String(fix.status?.short || '').toUpperCase();
      const statusLong = String(fix.status?.long || '');

      let status: 'LIVE' | 'HT' | 'FT' | 'UPCOMING' = 'UPCOMING';
      if (LIVE_SHORT_CODES.has(statusShort)) {
        status = 'LIVE';
      } else if (FINISHED_SHORT_CODES.has(statusShort)) {
        status = 'FT';
      } else {
        status = 'UPCOMING';
      }

      if (forceLiveOnly && status !== 'LIVE') {
        return null;
      }

      const minuteLabel =
        statusShort === 'HT'
          ? 'HT'
          : fix.status?.elapsed
            ? `${fix.status.elapsed}'`
            : statusShort || '';

      return {
        id: String(fix.id || `${lg.id}_${teams.home?.name}_${teams.away?.name}`),
        leagueCode: String(lg.id || 'world'),
        leagueName: String(lg.name || 'World Football'),
        leagueCountry: String(lg.country || ''),
        homeTeam: String(teams.home?.name || 'Home'),
        awayTeam: String(teams.away?.name || 'Away'),
        homeLogo: String(teams.home?.logo || ''),
        awayLogo: String(teams.away?.logo || ''),
        homeScore: Number(goals.home ?? 0),
        awayScore: Number(goals.away ?? 0),
        status,
        minute: minuteLabel,
        kickoffIso: String(fix.date || new Date().toISOString()),
        venue: String(fix.venue?.name || ''),
        detail: String(statusLong || statusShort),
      };
    };

    const liveMatches = rawLive
      .map((item) => mapFixture(item, true))
      .filter((m): m is LiveMatchDto => m !== null);

    const todayMatches = rawToday
      .map((item) => mapFixture(item, false))
      .filter((m): m is LiveMatchDto => m !== null);

    const upcomingMatches = todayMatches
      .filter((m) => m.status === 'UPCOMING')
      .sort((a, b) => new Date(a.kickoffIso).getTime() - new Date(b.kickoffIso).getTime());

    const finishedMatches = todayMatches
      .filter((m) => m.status === 'FT')
      .sort((a, b) => new Date(b.kickoffIso).getTime() - new Date(a.kickoffIso).getTime());

    const apiError = apiErrors.length > 0 ? Array.from(new Set(apiErrors)).join(' | ') : undefined;
    const result = { liveMatches, upcomingMatches, finishedMatches, apiError };

    if (!apiError) {
      API_SPORTS_CACHE.set('api_sports_matches', {
        data: result,
        expiresAt: Date.now() + 55 * 1000,
      });
    }
    return result;
  }

  function classifyNewsItem(headline: string, description: string): 'transfer' | 'injury' | 'breaking' | 'news' {
    const text = `${headline} ${description}`.toLowerCase();
    if (/(transfer|sign|signing|signed|bid|loan|deal|contract|release clause|swap|free agent|target|join)/i.test(text)) {
      return 'transfer';
    }
    if (/(injury|injured|illness|ruled out|sidelined|hamstring|acl|knee|ankle|fitness|scan|surgery|recover)/i.test(text)) {
      return 'injury';
    }
    if (/(breaking|official|confirmed|sack|sacked|appointed|banned|red card)/i.test(text)) {
      return 'breaking';
    }
    return 'news';
  }

  async function fetchEspnNews(): Promise<LiveNewsDto[]> {
    const cached = ESPN_NEWS_CACHE.get('soccer_news');
    if (cached && cached.expiresAt > Date.now()) return cached.data;

    const endpoints = [
      { url: 'https://site.api.espn.com/apis/site/v2/sports/soccer/eng.1/news?limit=12', league: 'Premier League' },
      { url: 'https://site.api.espn.com/apis/site/v2/sports/soccer/esp.1/news?limit=8', league: 'La Liga' },
      { url: 'https://site.api.espn.com/apis/site/v2/sports/soccer/uefa.champions/news?limit=8', league: 'Champions League' },
      { url: 'https://site.api.espn.com/apis/site/v2/sports/soccer/all/news?limit=12', league: 'World Football' },
    ];

    const seen = new Set<string>();
    const items: LiveNewsDto[] = [];

    const results = await Promise.all(
      endpoints.map(async (ep) => {
        try {
          const r = await fetch(ep.url, { headers: { 'User-Agent': 'MirexFootballHub/1.0' } });
          if (!r.ok) return { league: ep.league, articles: [] as unknown[] };
          const d = (await r.json()) as { articles?: unknown[] };
          return { league: ep.league, articles: Array.isArray(d.articles) ? d.articles : [] };
        } catch {
          return { league: ep.league, articles: [] as unknown[] };
        }
      })
    );

    for (const group of results) {
      for (const raw of group.articles) {
        const a = raw as {
          id?: string | number;
          headline?: string;
          description?: string;
          published?: string;
          lastModified?: string;
          images?: Array<{ url?: string }>;
          links?: { web?: { href?: string } };
        };
        const id = String(a.id || '');
        const headline = String(a.headline || '').trim();
        if (!headline || seen.has(headline.toLowerCase())) continue;
        seen.add(headline.toLowerCase());
        const description = String(a.description || '').trim();
        const category = classifyNewsItem(headline, description);
        const publishedAt = String(a.published || a.lastModified || new Date().toISOString());
        const ageMs = Date.now() - new Date(publishedAt).getTime();
        const isRecent = !Number.isNaN(ageMs) && ageMs <= 36 * 3600 * 1000;

        items.push({
          id: id || `news_${items.length}`,
          headline,
          description,
          publishedAt,
          imageUrl: String(a.images?.[0]?.url || ''),
          url: String(a.links?.web?.href || 'https://www.espn.com/soccer/'),
          league: group.league,
          category,
          isBreaking: category !== 'news' || isRecent,
        });
      }
    }

    items.sort((a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime());
    ESPN_NEWS_CACHE.set('soccer_news', {
      data: items,
      expiresAt: Date.now() + 2 * 60 * 1000,
    });
    return items;
  }

  async function fetchEspnStandings(leagueCode = 'eng.1'): Promise<LiveStandingDto[]> {
    const cacheKey = `st_${leagueCode}`;
    const cached = ESPN_STANDINGS_CACHE.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) return cached.data;

    try {
      const r = await fetch(
        `https://site.api.espn.com/apis/v2/sports/soccer/${encodeURIComponent(leagueCode)}/standings`,
        { headers: { 'User-Agent': 'MirexFootballHub/1.0' } }
      );
      if (!r.ok) return [];
      const data = (await r.json()) as {
        children?: Array<{
          standings?: {
            entries?: Array<{
              team?: { displayName?: string; shortDisplayName?: string; logos?: Array<{ href?: string }> };
              note?: { description?: string; rank?: number };
              stats?: Array<{ abbreviation?: string; name?: string; value?: number; displayValue?: string }>;
            }>;
          };
        }>;
      };
      const entries = data.children?.[0]?.standings?.entries || [];
      const rows: LiveStandingDto[] = entries.map((e, idx) => {
        const statVal = (abbr: string) => {
          const found = e.stats?.find((s) => s.abbreviation === abbr || s.name === abbr);
          return found ? Number(found.value ?? found.displayValue ?? 0) : 0;
        };
        const statStr = (abbr: string) => {
          const found = e.stats?.find((s) => s.abbreviation === abbr || s.name === abbr);
          return String(found?.displayValue ?? '0');
        };
        return {
          rank: statVal('R') || idx + 1,
          team: String(e.team?.displayName || 'Team'),
          shortName: String(e.team?.shortDisplayName || e.team?.displayName || 'Team'),
          logo: String(e.team?.logos?.[0]?.href || ''),
          played: statVal('GP'),
          won: statVal('W'),
          drawn: statVal('D'),
          lost: statVal('L'),
          gd: statStr('GD'),
          points: statVal('P'),
          note: String(e.note?.description || ''),
        };
      });

      ESPN_STANDINGS_CACHE.set(cacheKey, {
        data: rows,
        expiresAt: Date.now() + 5 * 60 * 1000,
      });
      return rows;
    } catch {
      return [];
    }
  }

  const API_SPORTS_STANDINGS_CACHE = new Map<
    string,
    CacheEntry<{ standings: LiveStandingDto[]; error?: string }>
  >();

  async function fetchUplApiSportsStandings(): Promise<{
    standings: LiveStandingDto[];
    error?: string;
  }> {
    const cached = API_SPORTS_STANDINGS_CACHE.get('upl_2026');
    if (cached && cached.expiresAt > Date.now()) return cached.data;

    const apiKey = (
      process.env.FOOTBALL_API_KEY ||
      process.env.APISPORTS_KEY ||
      '8dcc62aee4c7aae4afc5eec07c1338af'
    ).trim();

    try {
      const seasonYear = new Date().getFullYear();
      const resp = await fetch(
        `https://v3.football.api-sports.io/standings?league=585&season=${seasonYear}`,
        { headers: { 'x-apisports-key': apiKey, 'User-Agent': 'MirexFootballHub/1.0' } }
      );
      if (!resp.ok) {
        return { standings: [], error: `API-Football Standings HTTP ${resp.status}` };
      }
      const json = (await resp.json()) as {
        errors?: unknown;
        response?: Array<{ league?: { standings?: Array<Array<any>> } }>;
      };
      const errMsg = extractApiSportsErrors(json?.errors);
      const rawTable = json?.response?.[0]?.league?.standings?.[0] || [];
      const standings: LiveStandingDto[] = rawTable.map((row: any) => ({
        rank: Number(row.rank || 0),
        team: String(row.team?.name || 'Team'),
        shortName: String(row.team?.name || 'Team'),
        logo: String(row.team?.logo || ''),
        played: Number(row.all?.played || 0),
        won: Number(row.all?.win || 0),
        drawn: Number(row.all?.draw || 0),
        lost: Number(row.all?.lose || 0),
        gd: String(row.goalsDiff ?? '0'),
        points: Number(row.points || 0),
        note: String(row.description || ''),
      }));
      const out = { standings, error: errMsg || undefined };
      API_SPORTS_STANDINGS_CACHE.set('upl_2026', {
        data: out,
        expiresAt: Date.now() + 10 * 60 * 1000,
      });
      return out;
    } catch (err: unknown) {
      return {
        standings: [],
        error: err instanceof Error ? err.message : 'Failed to fetch Uganda Premier League standings',
      };
    }
  }

  // Real Live Scores, Fixtures, Results & Standings
  app.get('/api/football/live-data', async (req: Request, res: Response) => {
    const standingsLeague = typeof req.query.league === 'string' && req.query.league.trim()
      ? req.query.league.trim()
      : 'eng.1';

    const standingsPromise =
      standingsLeague === 'ug.1' || standingsLeague === '585'
        ? fetchUplApiSportsStandings()
        : fetchEspnStandings(standingsLeague).then((standings) => ({
            standings,
            error: undefined as string | undefined,
          }));

    const [apiData, standingsRes] = await Promise.all([
      fetchApiSportsMatches(),
      standingsPromise,
    ]);

    const hasErrorAndNoMatches =
      Boolean(apiData.apiError) &&
      apiData.liveMatches.length === 0 &&
      apiData.upcomingMatches.length === 0 &&
      apiData.finishedMatches.length === 0;

    res.status(hasErrorAndNoMatches ? 502 : 200).json({
      liveMatches: apiData.liveMatches,
      upcomingMatches: apiData.upcomingMatches,
      finishedMatches: apiData.finishedMatches,
      standings: standingsRes.standings,
      standingsLeague,
      standingsError: standingsRes.error || '',
      apiError: apiData.apiError || '',
      apiSource: 'API-Football',
      syncedAt: Date.now(),
    });
  });

  // Real Transfer & Injury Breaking News Alerts (ESPN Live Feed)
  app.get('/api/football/transfers', async (_req: Request, res: Response) => {
    const articles = await fetchEspnNews();
    const transferAndInjury = articles.filter((a) => a.category === 'transfer' || a.category === 'injury' || a.category === 'breaking');
    const breakingAlert = transferAndInjury[0] || articles[0] || null;
    res.json({
      breakingAlert,
      alerts: transferAndInjury.slice(0, 15),
      allNews: articles.slice(0, 20),
      syncedAt: Date.now(),
    });
  });

  // Real Daily 9 AM Football Quiz (UTC+3 East Africa Time / Kampala)
  function getKampalaQuizCycleInfo() {
    // 9:00 AM EAT = 06:00 UTC. Shifting by +3h gives EAT, then shifting back 9h aligns cycle boundaries to 9:00 AM EAT.
    const nowMs = Date.now();
    const eatOffsetMs = 3 * 3600 * 1000;
    const eatNow = new Date(nowMs + eatOffsetMs);
    const shiftedFor9Am = new Date(nowMs + eatOffsetMs - 9 * 3600 * 1000);
    const dateKey = shiftedFor9Am.toISOString().slice(0, 10);

    // Next 9:00 AM EAT timestamp
    const nextEat = new Date(eatNow);
    nextEat.setUTCHours(9, 0, 0, 0);
    if (eatNow.getUTCHours() >= 9) {
      nextEat.setUTCDate(nextEat.getUTCDate() + 1);
    }
    const nextUnlockMs = nextEat.getTime() - eatOffsetMs;

    return {
      dateKey,
      unlockLabel: '9:00 AM EAT',
      nextUnlockMs,
      eatHour: eatNow.getUTCHours(),
    };
  }

  app.get('/api/quiz/daily', async (_req: Request, res: Response) => {
    const { dateKey, unlockLabel, nextUnlockMs } = getKampalaQuizCycleInfo();
    const cachedQuiz = DAILY_QUIZ_CACHE.get(dateKey);
    if (cachedQuiz && cachedQuiz.expiresAt > Date.now()) {
      res.json({
        ...cachedQuiz.data,
        nextUnlockMs,
        unlockLabel,
        cached: true,
      });
      return;
    }

    const ai = getGeminiClient();
    const [standings, news, eplMatches] = await Promise.all([
      fetchEspnStandings('eng.1'),
      fetchEspnNews(),
      fetchEspnMatches('eng.1', 'Premier League'),
    ]);

    // Primary: Grounded live Gemini quiz question for today's date (cached 24h per 9 AM cycle)
    if (ai && Date.now() >= footballQuotaPausedUntil) {
      try {
        await enforceFootballAiSpacing();
        const contextHeadline = news[0]?.headline || '';
        const leader = standings[0] ? `${standings[0].team} (${standings[0].points} pts)` : '';
        const response = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: `Generate 1 real, verifiable football trivia or live-season quiz question for ${dateKey}. Live context: Premier League leader ${leader}. Top headline: "${contextHeadline}". Make it fun for global & Ugandan football fans (Premier League, Champions League, World Cup, or AFCON/Uganda Cranes). Provide 4 distinct plausible options and a short factual explanation.`,
          config: {
            systemInstruction:
              'You are the Mirex Daily Football Quiz master. Use Google Search to verify 100% factual football information. Never invent stats or scores.',
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            tools: [{ googleSearch: {} }],
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                question: { type: Type.STRING },
                options: { type: Type.ARRAY, items: { type: Type.STRING } },
                correctIndex: { type: Type.INTEGER },
                explanation: { type: Type.STRING },
                category: { type: Type.STRING },
              },
              required: ['question', 'options', 'correctIndex', 'explanation', 'category'],
            },
          },
        });

        const parsed = JSON.parse((response.text ?? '{}').trim()) as {
          question?: string;
          options?: unknown;
          correctIndex?: number;
          explanation?: string;
          category?: string;
        };
        const options = Array.isArray(parsed.options)
          ? parsed.options.filter((o): o is string => typeof o === 'string' && o.trim().length > 0).slice(0, 4)
          : [];
        const idx = typeof parsed.correctIndex === 'number' ? parsed.correctIndex : 0;
        if (parsed.question && options.length === 4 && idx >= 0 && idx < 4) {
          const sources = extractGroundingSources(response.candidates, 2);
          const quizPayload = {
            dateKey,
            question: parsed.question.trim(),
            options,
            correctIndex: idx,
            explanation: (parsed.explanation || 'Verified via live football data.').trim(),
            category: (parsed.category || 'Live Football').trim(),
            sourceLabel: sources[0]?.title || 'Live Football Search',
            sourceUrl: sources[0]?.uri || 'https://www.espn.com/soccer/',
            unlockLabel,
            nextUnlockMs,
          };
          DAILY_QUIZ_CACHE.set(dateKey, {
            data: quizPayload,
            expiresAt: nextUnlockMs,
          });
          res.json(quizPayload);
          return;
        }
      } catch (err) {
        const { isQuota } = extractErrorInfo(err);
        if (isQuota) {
          footballQuotaPausedUntil = Date.now() + 55 * 1000;
        }
      }
    }

    // Real Fallback built dynamically from Live ESPN Standings & Results (never hardcoded fake trivia)
    if (standings.length >= 4) {
      const seedDay = Number(dateKey.replace(/-/g, '')) || 1;
      const mode = seedDay % 3;

      if (mode === 0) {
        const leader = standings[0];
        const challengers = [standings[1], standings[2], standings[3]];
        const allNames = [leader.team, ...challengers.map((c) => c.team)];
        const rotate = seedDay % 4;
        const rotated = [...allNames.slice(rotate), ...allNames.slice(0, rotate)];
        const correctIndex = rotated.indexOf(leader.team);

        const quizPayload = {
          dateKey,
          question: `Based on today's live Premier League table, which club sits #1 with ${leader.points} points (${leader.played} matches played)?`,
          options: rotated,
          correctIndex,
          explanation: `${leader.team} leads the 2026-27 Premier League standings with ${leader.points} points (${leader.won}W-${leader.drawn}D-${leader.lost}L, GD ${leader.gd}).`,
          category: 'Live Premier League',
          sourceLabel: 'ESPN Live Standings',
          sourceUrl: 'https://www.espn.com/soccer/table/_/league/eng.1',
          unlockLabel,
          nextUnlockMs,
        };
        DAILY_QUIZ_CACHE.set(dateKey, { data: quizPayload, expiresAt: Date.now() + 15 * 60 * 1000 });
        res.json(quizPayload);
        return;
      }

      if (mode === 1) {
        const target = standings[1];
        const pool = [standings[0], target, standings[2], standings[4] || standings[3]];
        const names = pool.map((t) => t.team);
        const rotate = (seedDay + 1) % 4;
        const rotated = [...names.slice(rotate), ...names.slice(0, rotate)];
        const correctIndex = rotated.indexOf(target.team);
        const quizPayload = {
          dateKey,
          question: `In the live Premier League standings, which team currently holds 2nd place with ${target.points} points?`,
          options: rotated,
          correctIndex,
          explanation: `${target.team} is 2nd in the live table with ${target.points} points and goal difference ${target.gd}.`,
          category: 'Live Standings',
          sourceLabel: 'ESPN Live Standings',
          sourceUrl: 'https://www.espn.com/soccer/table/_/league/eng.1',
          unlockLabel,
          nextUnlockMs,
        };
        DAILY_QUIZ_CACHE.set(dateKey, { data: quizPayload, expiresAt: Date.now() + 15 * 60 * 1000 });
        res.json(quizPayload);
        return;
      }

      const bestGd = [...standings].sort((a, b) => Number(b.gd) - Number(a.gd))[0] || standings[0];
      const others = standings.filter((s) => s.team !== bestGd.team).slice(0, 3);
      const names = [bestGd.team, ...others.map((o) => o.team)];
      const rotate = (seedDay + 2) % 4;
      const rotated = [...names.slice(rotate), ...names.slice(0, rotate)];
      const correctIndex = rotated.indexOf(bestGd.team);
      const quizPayload = {
        dateKey,
        question: `Which Premier League club currently has the best goal difference (${bestGd.gd}) in the live table?`,
        options: rotated,
        correctIndex,
        explanation: `${bestGd.team} boasts a ${bestGd.gd} goal difference across ${bestGd.played} league matches.`,
        category: 'Live League Stats',
        sourceLabel: 'ESPN Live Standings',
        sourceUrl: 'https://www.espn.com/soccer/table/_/league/eng.1',
        unlockLabel,
        nextUnlockMs,
      };
      DAILY_QUIZ_CACHE.set(dateKey, { data: quizPayload, expiresAt: Date.now() + 15 * 60 * 1000 });
      res.json(quizPayload);
      return;
    }

    if (eplMatches.length > 0) {
      const m = eplMatches[0];
      const options = [m.homeTeam, m.awayTeam, 'Draw / Tie', 'Match Postponed'];
      const correctIndex = m.status === 'FT' ? (m.homeScore > m.awayScore ? 0 : m.awayScore > m.homeScore ? 1 : 2) : 0;
      res.json({
        dateKey,
        question: `In the featured live fixture ${m.homeTeam} vs ${m.awayTeam}, which club is the home side?`,
        options: [m.homeTeam, m.awayTeam, `${m.homeTeam} (Away)`, 'Neutral Ground'],
        correctIndex: 0,
        explanation: `${m.homeTeam} hosts ${m.awayTeam} (${m.detail || m.leagueName}).`,
        category: 'Live Matchday',
        sourceLabel: 'ESPN Matchday Feed',
        sourceUrl: 'https://www.espn.com/soccer/scoreboard',
        unlockLabel,
        nextUnlockMs,
      });
      return;
    }

    res.status(503).json({
      error: 'Live football quiz data is temporarily unavailable. Please try again in a moment.',
    });
  });

  // Real Mobile Money Payment Routes (MTN MoMo / Airtel Money / Flutterwave Uganda - 500 / 5,000 / 10,000 UGX)
  const ALLOWED_MOMO_AMOUNTS_UGX = new Set([500, 5000, 10000]);
  const MOMO_PENDING_REFS = new Map<
    string,
    {
      provider: 'mtn' | 'airtel' | 'flutterwave';
      phone: string;
      amountUgx: number;
      uid: string;
      createdAt: number;
    }
  >();

  app.post('/api/payments/momo/initiate', async (req: Request, res: Response) => {
    const body = req.body as {
      provider?: 'mtn' | 'airtel';
      phone?: string;
      uid?: string;
      displayName?: string;
      purpose?: string;
      amountUgx?: number;
    };

    const provider = body?.provider === 'airtel' ? 'airtel' : 'mtn';
    const rawPhone = typeof body?.phone === 'string' ? body.phone.replace(/[^\d+]/g, '') : '';
    const uid = typeof body?.uid === 'string' ? body.uid.trim() : '';
    const requestedAmount =
      typeof body?.amountUgx === 'number' && Number.isFinite(body.amountUgx)
        ? Math.round(body.amountUgx)
        : 5000;
    const purposeLabel =
      typeof body?.purpose === 'string' && body.purpose.trim()
        ? body.purpose.trim().slice(0, 60)
        : 'Mirex Gold 1 Month';

    if (!uid) {
      res.status(401).json({ error: 'Please sign in before completing Mobile Money payment.' });
      return;
    }
    if (!ALLOWED_MOMO_AMOUNTS_UGX.has(requestedAmount)) {
      res.status(400).json({
        error: 'Unsupported Mobile Money amount. Allowed amounts: 500, 5,000, or 10,000 UGX.',
      });
      return;
    }
    if (rawPhone.length < 9) {
      res.status(400).json({ error: 'Enter a valid MTN or Airtel Uganda phone number (e.g. 077... or 070...).' });
      return;
    }

    const normalizedPhone = rawPhone.startsWith('0')
      ? `256${rawPhone.slice(1)}`
      : rawPhone.replace(/^\+/, '');
    const txRef = `MIREX_PAY_${Date.now()}_${Math.random().toString(36).slice(2, 8).toUpperCase()}`;

    // Option 1: Real Flutterwave Uganda Mobile Money API if configured
    const flwKey = process.env.FLW_SECRET_KEY?.trim();
    if (flwKey) {
      try {
        const flwResp = await fetch('https://api.flutterwave.com/v3/charges?type=mobile_money_uganda', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${flwKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            tx_ref: txRef,
            amount: String(requestedAmount),
            currency: 'UGX',
            network: provider === 'airtel' ? 'AIRTEL' : 'MTN',
            email: `${uid}@mirex.app`,
            phone_number: normalizedPhone,
            fullname: body?.displayName || 'Mirex Member',
            meta: { uid, plan: purposeLabel, amountUgx: requestedAmount },
          }),
        });
        const flwJson = (await flwResp.json()) as {
          status?: string;
          message?: string;
          data?: { id?: number | string; flw_ref?: string; status?: string };
          meta?: { authorization?: { redirect?: string; mode?: string } };
        };
        if (!flwResp.ok || flwJson.status !== 'success') {
          res.status(502).json({
            error: flwJson.message || 'Mobile Money gateway rejected the charge request.',
          });
          return;
        }
        MOMO_PENDING_REFS.set(txRef, {
          provider: 'flutterwave',
          phone: normalizedPhone,
          amountUgx: requestedAmount,
          uid,
          createdAt: Date.now(),
        });
        res.json({
          referenceId: txRef,
          provider,
          status: 'PENDING',
          amountUgx: requestedAmount,
          redirectUrl: flwJson.meta?.authorization?.redirect || null,
          message: `Approve the ${requestedAmount.toLocaleString()} UGX ${provider.toUpperCase()} Mobile Money prompt on ${normalizedPhone}.`,
        });
        return;
      } catch {
        res.status(502).json({ error: 'Failed to reach Mobile Money payment processor.' });
        return;
      }
    }

    // Option 2: Direct MTN MoMo Collections API if configured
    const momoSubKey = process.env.MOMO_SUBSCRIPTION_KEY?.trim();
    const momoUser = process.env.MOMO_API_USER?.trim();
    const momoApiKey = process.env.MOMO_API_KEY?.trim();
    const momoEnv = process.env.MOMO_ENV?.trim() || 'sandbox';
    const momoBase = momoEnv === 'production'
      ? 'https://proxy.momoapi.mtn.com'
      : 'https://sandbox.momodeveloper.mtn.com';

    if (provider === 'mtn' && momoSubKey && momoUser && momoApiKey) {
      try {
        const basicAuth = Buffer.from(`${momoUser}:${momoApiKey}`).toString('base64');
        const tokenResp = await fetch(`${momoBase}/collection/token/`, {
          method: 'POST',
          headers: {
            Authorization: `Basic ${basicAuth}`,
            'Ocp-Apim-Subscription-Key': momoSubKey,
          },
        });
        if (!tokenResp.ok) {
          res.status(502).json({ error: 'MTN MoMo authentication failed. Check MOMO_API_USER / MOMO_API_KEY.' });
          return;
        }
        const { access_token } = (await tokenResp.json()) as { access_token?: string };
        const uuidRef = crypto.randomUUID();
        const payResp = await fetch(`${momoBase}/collection/v1_0/requesttopay`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${access_token}`,
            'X-Reference-Id': uuidRef,
            'X-Target-Environment': momoEnv === 'production' ? 'mtnuganda' : 'sandbox',
            'Ocp-Apim-Subscription-Key': momoSubKey,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            amount: String(requestedAmount),
            currency: momoEnv === 'production' ? 'UGX' : 'EUR',
            externalId: txRef,
            payer: { partyIdType: 'MSISDN', partyId: normalizedPhone },
            payerMessage: purposeLabel,
            payeeNote: `${purposeLabel} (${uid})`,
          }),
        });
        if (payResp.status !== 202 && !payResp.ok) {
          res.status(502).json({ error: `MTN MoMo RequestToPay failed (${payResp.status}).` });
          return;
        }
        MOMO_PENDING_REFS.set(uuidRef, {
          provider: 'mtn',
          phone: normalizedPhone,
          amountUgx: requestedAmount,
          uid,
          createdAt: Date.now(),
        });
        res.json({
          referenceId: uuidRef,
          provider: 'mtn',
          status: 'PENDING',
          amountUgx: requestedAmount,
          message: `MTN MoMo prompt sent to ${normalizedPhone} for ${requestedAmount.toLocaleString()} UGX. Enter your PIN to confirm.`,
        });
        return;
      } catch {
        res.status(502).json({ error: 'Unable to connect to MTN MoMo Collections API.' });
        return;
      }
    }

    // Honest unconfigured state (NEVER fake success!)
    res.status(503).json({
      code: 'GATEWAY_NOT_CONFIGURED',
      error:
        `Live MTN MoMo / Airtel Money merchant credentials are not configured yet on this server. Add FLW_SECRET_KEY or MOMO_SUBSCRIPTION_KEY + MOMO_API_USER + MOMO_API_KEY in Settings > Secrets to process real ${requestedAmount.toLocaleString()} UGX payments.`,
    });
  });

  app.get('/api/payments/momo/status/:ref', async (req: Request, res: Response) => {
    const ref = String(req.params.ref || '').trim();
    if (!ref) {
      res.status(400).json({ error: 'Missing payment reference.' });
      return;
    }
    const pending = MOMO_PENDING_REFS.get(ref);

    const flwKey = process.env.FLW_SECRET_KEY?.trim();
    if (flwKey && (ref.startsWith('MIREX_PAY_') || ref.startsWith('MIREX_GOLD_'))) {
      try {
        const verifyResp = await fetch(
          `https://api.flutterwave.com/v3/transactions/verify_by_reference?tx_ref=${encodeURIComponent(ref)}`,
          { headers: { Authorization: `Bearer ${flwKey}` } }
        );
        const verifyJson = (await verifyResp.json()) as {
          status?: string;
          data?: { status?: string; amount?: number; currency?: string };
        };
        const txStatus = String(verifyJson.data?.status || '').toLowerCase();
        if (verifyResp.ok && verifyJson.status === 'success' && txStatus === 'successful') {
          res.json({
            referenceId: ref,
            status: 'SUCCESSFUL',
            amountUgx: verifyJson.data?.amount || pending?.amountUgx || 5000,
          });
          return;
        }
        if (txStatus === 'failed') {
          res.json({ referenceId: ref, status: 'FAILED' });
          return;
        }
        res.json({ referenceId: ref, status: 'PENDING' });
        return;
      } catch {
        res.status(502).json({ error: 'Unable to verify Flutterwave transaction status.' });
        return;
      }
    }

    const momoSubKey = process.env.MOMO_SUBSCRIPTION_KEY?.trim();
    const momoUser = process.env.MOMO_API_USER?.trim();
    const momoApiKey = process.env.MOMO_API_KEY?.trim();
    const momoEnv = process.env.MOMO_ENV?.trim() || 'sandbox';
    const momoBase = momoEnv === 'production'
      ? 'https://proxy.momoapi.mtn.com'
      : 'https://sandbox.momodeveloper.mtn.com';

    if (momoSubKey && momoUser && momoApiKey) {
      try {
        const basicAuth = Buffer.from(`${momoUser}:${momoApiKey}`).toString('base64');
        const tokenResp = await fetch(`${momoBase}/collection/token/`, {
          method: 'POST',
          headers: {
            Authorization: `Basic ${basicAuth}`,
            'Ocp-Apim-Subscription-Key': momoSubKey,
          },
        });
        const { access_token } = (await tokenResp.json()) as { access_token?: string };
        const statusResp = await fetch(`${momoBase}/collection/v1_0/requesttopay/${encodeURIComponent(ref)}`, {
          headers: {
            Authorization: `Bearer ${access_token}`,
            'X-Target-Environment': momoEnv === 'production' ? 'mtnuganda' : 'sandbox',
            'Ocp-Apim-Subscription-Key': momoSubKey,
          },
        });
        const statusJson = (await statusResp.json()) as { status?: string };
        res.json({
          referenceId: ref,
          status: statusJson.status || 'PENDING',
          amountUgx: pending?.amountUgx || 5000,
        });
        return;
      } catch {
        res.status(502).json({ error: 'Unable to query MTN MoMo payment status.' });
        return;
      }
    }

    res.status(503).json({
      code: 'GATEWAY_NOT_CONFIGURED',
      error: 'Payment gateway is not configured to verify transaction status.',
    });
  });

  // Unlimited Worldwide Football Search (Live ESPN + Gemini Google Search)
  app.post('/api/football/search', async (req: Request, res: Response) => {
    const body = req.body as {
      query?: string;
      filter?: 'all' | 'players' | 'matches' | 'highlights' | 'clubs' | 'history';
    };

    const rawQuery = typeof body?.query === 'string' ? body.query.trim() : '';
    if (!rawQuery) {
      res.status(400).json({ error: 'Please enter a player, team, match, or football topic to search.' });
      return;
    }

    const query = rawQuery.slice(0, 300);
    const filter = body?.filter || 'all';
    const cacheKey = `${filter}::${query.toLowerCase()}`;

    const cached = FOOTBALL_SEARCH_CACHE.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      res.json({ ...cached.data, cached: true });
      return;
    }

    const qLower = query.toLowerCase();
    const [allNews, eplStandings, ...leagueMatches] = await Promise.all([
      fetchEspnNews(),
      fetchEspnStandings('eng.1'),
      ...ESPN_LEAGUES.map((l) => fetchEspnMatches(l.code, l.name)),
    ]);

    const flatMatches = leagueMatches.flat();
    const matchedLiveMatches = flatMatches
      .filter(
        (m) =>
          m.homeTeam.toLowerCase().includes(qLower) ||
          m.awayTeam.toLowerCase().includes(qLower) ||
          m.leagueName.toLowerCase().includes(qLower)
      )
      .slice(0, 8);
    const matchedNews = allNews
      .filter(
        (n) =>
          n.headline.toLowerCase().includes(qLower) ||
          n.description.toLowerCase().includes(qLower) ||
          n.league.toLowerCase().includes(qLower)
      )
      .slice(0, 8);
    const matchedStandings = eplStandings
      .filter((s) => s.team.toLowerCase().includes(qLower) || s.shortName.toLowerCase().includes(qLower))
      .slice(0, 5);

    const encoded = encodeURIComponent(query);
    const defaultYoutubeDiscovery = [
      {
        id: 'yt_highlights',
        title: `${query} — Match Highlights & Best Goals`,
        channel: 'YouTube Worldwide Search',
        url: `https://www.youtube.com/results?search_query=${encoded}+football+highlights+goals`,
        tag: 'Highlights',
      },
      {
        id: 'yt_skills',
        title: `${query} — Skills, Documentary & Career Moments`,
        channel: 'YouTube Worldwide Search',
        url: `https://www.youtube.com/results?search_query=${encoded}+skills+story`,
        tag: 'Skills & Bio',
      },
      {
        id: 'yt_analysis',
        title: `${query} — Live News, Tactical Breakdown & Reactions`,
        channel: 'YouTube Worldwide Search',
        url: `https://www.youtube.com/results?search_query=${encoded}+analysis+news`,
        tag: 'Analysis',
      },
    ];

    const ai = getGeminiClient();
    const canUseAi = Boolean(ai) && Date.now() >= footballQuotaPausedUntil;

    const filterContext: Record<string, string> = {
      all: 'Provide a complete, up-to-date worldwide football answer covering current facts, live context, stats, and history where relevant.',
      players:
        'Focus on the football player (current star or retired/past legend): current or past clubs, nationality, position, career goals/assists/caps, major trophies, and playing style.',
      matches:
        'Focus on the latest live or recent match scores, upcoming kickoff dates/times, lineups, standings impact, and head-to-head stats.',
      highlights:
        'Focus on memorable goals, match highlights, decisive moments, tactical turning points, and video search angles.',
      clubs:
        'Focus on the club or national team: current squad stars, manager, current league position, recent form, stadium, and trophy history.',
      history:
        'Focus on football history, legendary eras, tournament records, and iconic moments.',
    };

    if (canUseAi && ai) {
      try {
        await enforceFootballAiSpacing();
        const todayIso = new Date().toISOString().slice(0, 10);
        const response = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: `Search query: "${query}"\nScope: ${filter}\nCurrent date: ${todayIso}`,
          config: {
            systemInstruction:
              'You are the Mirex Worldwide Football Search Engine. Use Google Search to retrieve accurate, real-world, live football knowledge from anywhere in the world — current players, past football legends, live scores, transfers, Uganda/African football, European leagues, World Cup history, tactics, or rules. ' +
              `${filterContext[filter] || filterContext.all} ` +
              'Format cleanly with short Markdown headings (### Summary, ### Key Facts & Stats, ### Highlights & Career Notes) and concise bullet points with verified numbers. Do not invent fake scores or unverified facts.',
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            tools: [{ googleSearch: {} }],
          },
        });

        const answer = (response.text ?? '').trim();
        if (answer) {
          const sources = extractGroundingSources(response.candidates, 10);
          const searchQueries = extractWebSearchQueries(response.candidates);
          const directVideoSources = sources
            .filter((s) => /youtube\.com|youtu\.be/i.test(s.uri))
            .map((s, idx) => ({
              id: `yt_src_${idx}`,
              title: s.title,
              channel: 'YouTube Video / Source',
              url: s.uri,
              tag: 'Grounded Link',
            }));

          const payload = {
            query,
            filter,
            answer,
            sources,
            liveMatches: matchedLiveMatches,
            liveNews: matchedNews,
            liveStandings: matchedStandings,
            youtubeDiscovery: [...directVideoSources, ...defaultYoutubeDiscovery].slice(0, 4),
            relatedQueries: Array.from(
              new Set([
                ...searchQueries,
                `${query} career stats and trophies`,
                `${query} latest highlights`,
                `${query} latest news`,
              ])
            ).slice(0, 4),
            updatedAt: Date.now(),
          };

          if (FOOTBALL_SEARCH_CACHE.size >= 100) {
            const oldestKey = FOOTBALL_SEARCH_CACHE.keys().next().value;
            if (oldestKey) FOOTBALL_SEARCH_CACHE.delete(oldestKey);
          }
          FOOTBALL_SEARCH_CACHE.set(cacheKey, {
            data: payload,
            expiresAt: Date.now() + 15 * 60 * 1000,
          });

          res.json(payload);
          return;
        }
      } catch (err: unknown) {
        const { isQuota } = extractErrorInfo(err);
        if (isQuota) {
          footballQuotaPausedUntil = Date.now() + 55 * 1000;
        }
        // Fall through cleanly if live ESPN data matched!
        if (matchedLiveMatches.length === 0 && matchedNews.length === 0 && matchedStandings.length === 0) {
          const info = extractErrorInfo(err);
          res.status(info.status).json({
            error: info.message,
            ...(isQuota ? { code: 'QUOTA_EXCEEDED' } : {}),
          });
          return;
        }
      }
    }

    // Build honest summary from live ESPN hits when AI isn't configured or temporarily rate-limited
    if (matchedLiveMatches.length > 0 || matchedNews.length > 0 || matchedStandings.length > 0) {
      const lines: string[] = [`### Live ESPN Results for "${query}"`];
      if (matchedStandings.length > 0) {
        for (const s of matchedStandings) {
          lines.push(`- **${s.team}**: #${s.rank} in Premier League (${s.points} pts, ${s.played} GP, GD ${s.gd})`);
        }
      }
      if (matchedLiveMatches.length > 0) {
        lines.push('### Matches & Fixtures');
        for (const m of matchedLiveMatches) {
          lines.push(`- **${m.homeTeam} ${m.homeScore} - ${m.awayScore} ${m.awayTeam}** (${m.leagueName} • ${m.detail || m.status})`);
        }
      }
      if (matchedNews.length > 0) {
        lines.push('### Latest Headlines');
        for (const n of matchedNews.slice(0, 4)) {
          lines.push(`- **${n.headline}** — ${n.description}`);
        }
      }

      res.json({
        query,
        filter,
        answer: lines.join('\n'),
        sources: matchedNews.slice(0, 4).map((n) => ({ title: n.headline, uri: n.url })),
        liveMatches: matchedLiveMatches,
        liveNews: matchedNews,
        liveStandings: matchedStandings,
        youtubeDiscovery: defaultYoutubeDiscovery,
        relatedQueries: [`${query} table`, `${query} fixtures`, `${query} transfer news`],
        updatedAt: Date.now(),
      });
      return;
    }

    res.status(ai ? 429 : 503).json({
      error: ai ? QUOTA_FRIENDLY_MESSAGE : 'No live ESPN match found for that query and GEMINI_API_KEY is not configured.',
    });
  });

  // Live Football World Feed (Cached 5 min, 1 AI call max, 2s spacing, friendly 429 handling)
  app.post('/api/football/live', async (req: Request, res: Response) => {
    const body = req.body as { league?: string };
    const league = typeof body?.league === 'string' ? body.league.trim().slice(0, 60) : 'world football';
    const liveKey = league.toLowerCase();

    const cachedLive = FOOTBALL_LIVE_CACHE.get(liveKey);
    if (cachedLive && cachedLive.expiresAt > Date.now()) {
      res.json({ ...cachedLive.data, cached: true });
      return;
    }

    const ai = getGeminiClient();
    if (!ai || Date.now() < footballQuotaPausedUntil) {
      // Fallback gracefully using real live ESPN data
      const [news, standings, epl] = await Promise.all([
        fetchEspnNews(),
        fetchEspnStandings('eng.1'),
        fetchEspnMatches('eng.1', 'Premier League'),
      ]);
      const bullets = [
        `### Live ${league} Update`,
        ...epl.slice(0, 4).map((m) => `- **${m.homeTeam} ${m.homeScore}-${m.awayScore} ${m.awayTeam}** (${m.detail || m.status})`),
        '### Top Headlines',
        ...news.slice(0, 4).map((n) => `- ${n.headline}`),
        ...(standings.length > 0
          ? [`### Premier League Leaders`, ...standings.slice(0, 4).map((s) => `- #${s.rank} **${s.team}** (${s.points} pts)`)]
          : []),
      ].join('\n');
      res.json({
        league,
        briefing: bullets,
        sources: news.slice(0, 4).map((n) => ({ title: n.headline, uri: n.url })),
        syncedAt: Date.now(),
      });
      return;
    }

    try {
      await enforceFootballAiSpacing();
      const todayIso = new Date().toISOString().slice(0, 10);
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Give a real-time global football briefing for today (${todayIso}) focused on ${league}. Include: 1) Today's or most recent major match scores & upcoming big fixtures, 2) Top breaking football news & player headlines, 3) Current league leaders in Premier League, La Liga, Champions League, and African/Uganda football if available.`,
        config: {
          systemInstruction:
            'You are a fast live football ticker and broadcast desk. Use Google Search to pull the newest verified match scores, fixtures, and breaking football headlines for today. Keep sections crisp with clear bullet points and real scores.',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          tools: [{ googleSearch: {} }],
        },
      });

      const briefing = (response.text ?? '').trim();
      if (!briefing) {
        res.status(502).json({ error: 'Could not retrieve live football briefing.' });
        return;
      }

      const sources = extractGroundingSources(response.candidates, 8);
      const payload = {
        league,
        briefing,
        sources,
        syncedAt: Date.now(),
      };

      FOOTBALL_LIVE_CACHE.set(liveKey, {
        data: payload,
        expiresAt: Date.now() + 5 * 60 * 1000,
      });

      res.json(payload);
    } catch (err: unknown) {
      const { status, message, isQuota } = extractErrorInfo(err);
      if (isQuota) {
        footballQuotaPausedUntil = Date.now() + 55 * 1000;
      }
      res.status(status).json({
        error: message,
        ...(isQuota ? { code: 'QUOTA_EXCEEDED' } : {}),
      });
    }
  });

  // Bulletproof Multi-API Music Search (iTunes -> Deezer -> Audius -> CORS Proxy -> 20 Built-in Ugandan Songs)
  const MUSIC_CACHE = new Map<string, { data: unknown; expiresAt: number }>();

  app.get('/api/music/search', async (req: Request, res: Response) => {
    const rawQ = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const category =
      typeof req.query.category === 'string' ? req.query.category.trim().toLowerCase() : 'uganda';
    const searchTerm = rawQ || MUSIC_CATEGORY_TERMS[category] || MUSIC_CATEGORY_TERMS.uganda;
    const cacheKey = `${category}::${searchTerm.toLowerCase()}`;

    const cached = MUSIC_CACHE.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      res.json(cached.data);
      return;
    }

    const fetchJsonWithTimeout = async (url: string, timeoutMs = 6000) => {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), timeoutMs);
      try {
        const resp = await fetch(url, {
          signal: ctrl.signal,
          headers: { 'User-Agent': 'MirexWebPlayer/1.0' },
        });
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        return (await resp.json()) as Record<string, unknown>;
      } finally {
        clearTimeout(t);
      }
    };

    const parseItunes = (rawJson: Record<string, unknown>): BuiltinMusicTrack[] => {
      const results = Array.isArray(rawJson.results) ? rawJson.results : [];
      return results
        .map((r) => r as Record<string, unknown>)
        .filter((r) => Boolean(r.previewUrl && r.trackName && r.artistName))
        .map((r) => ({
          id: `it_${String(r.trackId || Math.random().toString(36).slice(2, 9))}`,
          title: String(r.trackName || '').trim(),
          artist: String(r.artistName || '').trim(),
          album: String(r.collectionName || '').trim(),
          coverUrl: String(r.artworkUrl100 || '').replace('100x100bb', '300x300bb'),
          previewUrl: String(r.previewUrl || '').replace(/^http:\/\//i, 'https://'),
          durationSec: Math.max(15, Math.min(90, Math.round(Number(r.trackTimeMillis || 30000) / 1000))),
          category,
          source: 'itunes' as const,
        }));
    };

    const parseDeezer = (rawJson: Record<string, unknown>): BuiltinMusicTrack[] => {
      const results = Array.isArray(rawJson.data) ? rawJson.data : [];
      return results
        .map((r) => r as Record<string, unknown>)
        .filter((r) => Boolean(r.preview && r.title))
        .map((r) => {
          const artistObj = (r.artist || {}) as Record<string, unknown>;
          const albumObj = (r.album || {}) as Record<string, unknown>;
          return {
            id: `dz_${String(r.id || Math.random().toString(36).slice(2, 9))}`,
            title: String(r.title || '').trim(),
            artist: String(artistObj.name || 'Artist').trim(),
            album: String(albumObj.title || '').trim(),
            coverUrl: String(albumObj.cover_medium || albumObj.cover_big || albumObj.cover || '').replace(
              /^http:\/\//i,
              'https://'
            ),
            previewUrl: String(r.preview || '').replace(/^http:\/\//i, 'https://'),
            durationSec: 60, // 30s preview replayed once to 1 min
            category,
            source: 'deezer' as const,
            replayOnce: true,
          };
        });
    };

    const parseAudius = (rawJson: Record<string, unknown>): BuiltinMusicTrack[] => {
      const results = Array.isArray(rawJson.data) ? rawJson.data : [];
      return results
        .map((r) => r as Record<string, unknown>)
        .filter((r) => Boolean(r.id && r.title && r.is_streamable !== false))
        .map((r) => {
          const userObj = (r.user || {}) as Record<string, unknown>;
          const artworkObj = (r.artwork || {}) as Record<string, unknown>;
          const id = String(r.id);
          return {
            id: `au_${id}`,
            title: String(r.title || '').trim(),
            artist: String(userObj.name || userObj.handle || 'Audius Artist').trim(),
            album: String(r.genre || 'Audius Full Track').trim(),
            coverUrl: String(artworkObj['480x480'] || artworkObj['150x150'] || artworkObj['1000x1000'] || ''),
            previewUrl: `https://discoveryprovider.audius.co/v1/tracks/${encodeURIComponent(id)}/stream`,
            durationSec: Math.max(30, Number(r.duration || 180)),
            category,
            source: 'audius' as const,
          };
        });
    };

    const encodedTerm = encodeURIComponent(searchTerm);
    const itunesUrl = `https://itunes.apple.com/search?term=${encodedTerm}&media=music&entity=song&limit=20`;
    const deezerUrl = `https://api.deezer.com/search?q=${encodedTerm}`;
    const audiusUrl = `https://discoveryprovider.audius.co/v1/tracks/search?query=${encodedTerm}`;

    const steps: Array<{
      label: string;
      url: string;
      parser: (d: Record<string, unknown>) => BuiltinMusicTrack[];
      sourceOverride?: 'proxy';
    }> = [
      { label: 'itunes', url: itunesUrl, parser: parseItunes },
      { label: 'deezer', url: deezerUrl, parser: parseDeezer },
      { label: 'audius', url: audiusUrl, parser: parseAudius },
      {
        label: 'corsproxy-itunes',
        url: `https://corsproxy.io/?url=${encodeURIComponent(itunesUrl)}`,
        parser: parseItunes,
        sourceOverride: 'proxy',
      },
      {
        label: 'corsproxy-deezer',
        url: `https://corsproxy.io/?url=${encodeURIComponent(deezerUrl)}`,
        parser: parseDeezer,
        sourceOverride: 'proxy',
      },
    ];

    let tracks: BuiltinMusicTrack[] = [];
    let resolvedSource = 'builtin';

    for (let attempt = 1; attempt <= 3 && tracks.length === 0; attempt++) {
      for (const step of steps) {
        try {
          const json = await fetchJsonWithTimeout(step.url, 5500);
          const parsed = step.parser(json);
          if (parsed.length > 0) {
            tracks = step.sourceOverride
              ? parsed.map((t) => ({ ...t, source: step.sourceOverride }))
              : parsed;
            resolvedSource = step.label;
            break;
          }
        } catch {
          // Wait 1 second before trying next fallback in chain
          await new Promise((r) => setTimeout(r, 1000));
        }
      }
    }

    if (tracks.length === 0) {
      const qLow = rawQ.toLowerCase();
      const matched = qLow
        ? BUILTIN_UGANDAN_SONGS.filter(
            (s) =>
              s.title.toLowerCase().includes(qLow) ||
              s.artist.toLowerCase().includes(qLow) ||
              (s.album || '').toLowerCase().includes(qLow)
          )
        : [];
      tracks = matched.length > 0 ? matched : BUILTIN_UGANDAN_SONGS;
      resolvedSource = 'builtin';
    }

    const payload = {
      tracks,
      query: searchTerm,
      source: resolvedSource,
      syncedAt: Date.now(),
    };
    MUSIC_CACHE.set(cacheKey, { data: payload, expiresAt: Date.now() + 5 * 60 * 1000 });
    res.json(payload);
  });

  // Animated & Club Badge Sticker Packs (Football, Funny, Love, Uganda, Mirex Gold + Store Packs)
  const notoAnim = (code: string) => `https://fonts.gstatic.com/s/e/notoemoji/latest/${code}/512.webp`;
  const svgBadgeSticker = (title: string, subtitle: string, bg1: string, bg2: string, emoji: string, ring = '#FFFFFF') => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${bg1}"/><stop offset="100%" stop-color="${bg2}"/></linearGradient></defs><circle cx="120" cy="120" r="108" fill="url(#g)" stroke="${ring}" stroke-width="8"/><text x="120" y="106" text-anchor="middle" font-size="64">${emoji}</text><text x="120" y="154" text-anchor="middle" fill="#FFFFFF" font-family="system-ui,sans-serif" font-weight="900" font-size="24">${title}</text><text x="120" y="180" text-anchor="middle" fill="rgba(255,255,255,0.9)" font-family="system-ui,sans-serif" font-weight="700" font-size="14">${subtitle}</text></svg>`;
    return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
  };

  const STICKER_PACKS = [
    {
      id: 'football',
      name: 'Football Stickers',
      badge: '⚽',
      defaultInstalled: true,
      stickers: [
        { id: 'fb_arsenal', label: 'Arsenal COYG', emoji: '🔴', motion: 'bounce', customUrl: svgBadgeSticker('ARSENAL', 'COYG!', '#EF0107', '#9C0206', '⚽') },
        { id: 'fb_chelsea', label: 'Chelsea Blues', emoji: '🔵', motion: 'pulse', customUrl: svgBadgeSticker('CHELSEA', 'KTBFFH', '#034694', '#022758', '🦁') },
        { id: 'fb_manutd', label: 'Man Utd GGMU', emoji: '👹', motion: 'wiggle', customUrl: svgBadgeSticker('MAN UTD', 'GGMU', '#DA291C', '#111111', '🔱') },
        { id: 'fb_kcca', label: 'KCCA FC', emoji: '💛', motion: 'bounce', customUrl: svgBadgeSticker('KCCA FC', 'KASASIRO BOYS', '#F59E0B', '#1D4ED8', '⚽') },
        { id: 'fb_cranes', label: 'Uganda Cranes', emoji: '🇺🇬', motion: 'float', customUrl: svgBadgeSticker('CRANES', 'UGANDA 🇺🇬', '#D90000', '#111111', '🦅', '#FCDC04') },
        { id: 'fb_1', label: 'GOOOAL!', emoji: '⚽', code: '26bd', motion: 'bounce' },
        { id: 'fb_2', label: 'Trophy Champion', emoji: '🏆', code: '1f3c6', motion: 'float' },
        { id: 'fb_3', label: 'Red Card!', emoji: '🟥', motion: 'wiggle', customUrl: svgBadgeSticker('RED CARD!', 'SENT OFF', '#DC2626', '#7F1D1D', '🟥') },
        { id: 'fb_4', label: 'Gold Medal', emoji: '🥇', code: '1f947', motion: 'pulse' },
        { id: 'fb_5', label: 'Top Form!', emoji: '🔥', code: '1f525', motion: 'dance' },
      ],
    },
    {
      id: 'funny',
      name: 'Funny Stickers',
      badge: '😂',
      defaultInstalled: true,
      stickers: [
        { id: 'fn_1', label: 'Eeeh Laugh', emoji: '😂', code: '1f602', motion: 'bounce' },
        { id: 'fn_2', label: 'ROFL', emoji: '🤣', code: '1f923', motion: 'wiggle' },
        { id: 'fn_3', label: 'Kikankane!', emoji: '🤯', code: '1f92f', motion: 'wiggle' },
        { id: 'fn_4', label: 'Banange!', emoji: '😱', code: '1f631', motion: 'bounce' },
        { id: 'fn_5', label: 'Gwe Boss!', emoji: '😎', code: '1f60e', motion: 'pulse' },
        { id: 'fn_6', label: 'Side Eye', emoji: '😒', code: '1f612', motion: 'wiggle' },
        { id: 'fn_7', label: 'Clown Move', emoji: '🤡', code: '1f921', motion: 'bounce' },
        { id: 'fn_8', label: 'Sweating', emoji: '😅', code: '1f605', motion: 'wiggle' },
        { id: 'fn_9', label: 'Crying Laugh', emoji: '😭', code: '1f62d', motion: 'bounce' },
        { id: 'fn_10', label: 'Sleepy', emoji: '😴', code: '1f634', motion: 'float' },
      ],
    },
    {
      id: 'love',
      name: 'Love Stickers',
      badge: '❤️',
      defaultInstalled: true,
      stickers: [
        { id: 'lv_1', label: 'Big Heart', emoji: '❤️', code: '2764_fe0f', motion: 'pulse' },
        { id: 'lv_2', label: 'In Love', emoji: '😍', code: '1f60d', motion: 'bounce' },
        { id: 'lv_3', label: 'Kiss You', emoji: '😘', code: '1f618', motion: 'float' },
        { id: 'lv_4', label: 'Sweet Hug', emoji: '🤗', code: '1f917', motion: 'wiggle' },
        { id: 'lv_5', label: 'Hearts', emoji: '🥰', code: '1f970', motion: 'float' },
        { id: 'lv_6', label: 'Sparkle Heart', emoji: '💖', code: '1f496', motion: 'pulse' },
        { id: 'lv_7', label: 'Red Rose', emoji: '🌹', code: '1f339', motion: 'float' },
        { id: 'lv_8', label: 'Fire Love', emoji: '❤️‍🔥', code: '2764_fe0f_200d_1f525', motion: 'pulse' },
        { id: 'lv_9', label: 'Couple', emoji: '💑', code: '1f491', motion: 'bounce' },
        { id: 'lv_10', label: 'Ring', emoji: '💍', code: '1f48d', motion: 'wiggle' },
      ],
    },
    {
      id: 'uganda',
      name: 'Uganda Stickers',
      badge: '🇺🇬',
      defaultInstalled: true,
      stickers: [
        { id: 'ug_1', label: 'Kampala Vibe', emoji: '🇺🇬', motion: 'pulse', customUrl: svgBadgeSticker('KAMPALA', 'PEARL OF AFRICA', '#111111', '#D90000', '🇺🇬', '#FCDC04') },
        { id: 'ug_2', label: 'Boda Speed', emoji: '🛵', code: '1f6f5', motion: 'float' },
        { id: 'ug_3', label: 'Rolex Time', emoji: '🌯', code: '1f32f', motion: 'bounce' },
        { id: 'ug_4', label: 'Webale Nyo', emoji: '🙏', code: '1f64f', motion: 'float' },
        { id: 'ug_5', label: 'Sente!', emoji: '💸', code: '1f4b8', motion: 'float' },
        { id: 'ug_6', label: 'Mpola Mpola', emoji: '🕺', code: '1f57a', motion: 'dance' },
        { id: 'ug_7', label: 'Gyebale Ko', emoji: '💪', code: '1f4aa', motion: 'bounce' },
        { id: 'ug_8', label: 'Matooke Love', emoji: '🍌', code: '1f34c', motion: 'wiggle' },
        { id: 'ug_9', label: 'For God & My Country', emoji: '🦅', motion: 'float', customUrl: svgBadgeSticker('UGANDA', 'PEARL PRIDE', '#B45309', '#111827', '🦅', '#FACC15') },
        { id: 'ug_10', label: 'Celebrate UG', emoji: '🎉', code: '1f389', motion: 'bounce' },
      ],
    },
    {
      id: 'mirex_gold',
      name: 'Mirex Gold Stickers',
      badge: '👑',
      defaultInstalled: true,
      stickers: [
        { id: 'mg_1', label: 'Mirex Gold VIP', emoji: '👑', motion: 'pulse', customUrl: svgBadgeSticker('MIREX GOLD', 'VIP MEMBER', '#B45309', '#78350F', '👑', '#FDE047') },
        { id: 'mg_2', label: 'Fan of Week', emoji: '🌟', motion: 'float', customUrl: svgBadgeSticker('FAN CROWN', '#1 SUPPORTER', '#D97706', '#111827', '🏆', '#FDE047') },
        { id: 'mg_3', label: 'Captain 10%', emoji: '🎖️', motion: 'bounce', customUrl: svgBadgeSticker('CAPTAIN', '10% TEAM BONUS', '#047857', '#064E3B', '🎖️', '#FACC15') },
        { id: 'mg_4', label: 'Crown King', emoji: '👑', code: '1f451', motion: 'float' },
        { id: 'mg_5', label: 'Gold Star', emoji: '🌟', code: '1f31f', motion: 'pulse' },
        { id: 'mg_6', label: 'Cash Rain', emoji: '💰', code: '1f4b0', motion: 'bounce' },
        { id: 'mg_7', label: '100% Real', emoji: '💯', code: '1f4af', motion: 'pulse' },
        { id: 'mg_8', label: 'Diamond', emoji: '💎', code: '1f48e', motion: 'float' },
      ],
    },
    {
      id: 'dance',
      name: 'Dance & Vibes',
      badge: '💃',
      defaultInstalled: false,
      stickers: [
        { id: 'dn_1', label: 'Salsa', emoji: '💃', code: '1f483', motion: 'dance' },
        { id: 'dn_2', label: 'Disco King', emoji: '🕺', code: '1f57a', motion: 'dance' },
        { id: 'dn_3', label: 'Party Vibe', emoji: '🥳', code: '1f973', motion: 'bounce' },
        { id: 'dn_4', label: 'Music Flow', emoji: '🎶', code: '1f3b6', motion: 'float' },
        { id: 'dn_5', label: 'Drum Beat', emoji: '🥁', code: '1f941', motion: 'wiggle' },
        { id: 'dn_6', label: 'DJ Drop', emoji: '🎧', code: '1f3a7', motion: 'pulse' },
        { id: 'dn_7', label: 'Boom!', emoji: '💥', code: '1f4a5', motion: 'pulse' },
        { id: 'dn_8', label: 'Clap Clap', emoji: '👏', code: '1f44f', motion: 'wiggle' },
      ],
    },
    {
      id: 'gospel',
      name: 'Gospel & Blessings',
      badge: '🙏',
      defaultInstalled: false,
      stickers: [
        { id: 'gp_1', label: 'Amen!', emoji: '🙏', code: '1f64f', motion: 'float' },
        { id: 'gp_2', label: 'Praise God', emoji: '🙌', code: '1f64c', motion: 'bounce' },
        { id: 'gp_3', label: 'Blessings', emoji: '✨', code: '2728', motion: 'pulse' },
        { id: 'gp_4', label: 'Peace Dove', emoji: '🕊️', code: '1f54a_fe0f', motion: 'float' },
        { id: 'gp_5', label: 'Sun Shine', emoji: '☀️', code: '2600_fe0f', motion: 'pulse' },
        { id: 'gp_6', label: 'Rainbow', emoji: '🌈', code: '1f308', motion: 'float' },
        { id: 'gp_7', label: 'Pure Heart', emoji: '🤍', code: '1f90d', motion: 'pulse' },
        { id: 'gp_8', label: 'Hallelujah', emoji: '🌟', code: '1f31f', motion: 'bounce' },
      ],
    },
    {
      id: 'birthday',
      name: 'Birthday Party',
      badge: '🎂',
      defaultInstalled: false,
      stickers: [
        { id: 'bd_1', label: 'Happy Bday!', emoji: '🎂', code: '1f382', motion: 'bounce' },
        { id: 'bd_2', label: 'Celebrate!', emoji: '🎉', code: '1f389', motion: 'wiggle' },
        { id: 'bd_3', label: 'Balloons', emoji: '🎈', code: '1f388', motion: 'float' },
        { id: 'bd_4', label: 'Gift For U', emoji: '🎁', code: '1f381', motion: 'bounce' },
        { id: 'bd_5', label: 'Confetti', emoji: '🎊', code: '1f38a', motion: 'dance' },
        { id: 'bd_6', label: 'Cheers!', emoji: '🥂', code: '1f942', motion: 'wiggle' },
      ],
    },
    {
      id: 'good_morning',
      name: 'Good Morning',
      badge: '☀️',
      defaultInstalled: false,
      stickers: [
        { id: 'gm_1', label: 'Morning!', emoji: '☀️', code: '2600_fe0f', motion: 'pulse' },
        { id: 'gm_2', label: 'Rise & Shine', emoji: '🌅', code: '1f305', motion: 'float' },
        { id: 'gm_3', label: 'Coffee Time', emoji: '☕', code: '2615', motion: 'wiggle' },
        { id: 'gm_4', label: 'Fresh Bloom', emoji: '🌻', code: '1f33b', motion: 'dance' },
        { id: 'gm_5', label: 'Big Smile', emoji: '😊', code: '1f60a', motion: 'bounce' },
        { id: 'gm_6', label: 'Wave Hi', emoji: '👋', code: '1f44b', motion: 'wiggle' },
      ],
    },
  ].map((pack) => ({
    ...pack,
    stickers: pack.stickers.map((s) => {
      const code = 'code' in s && typeof s.code === 'string' ? s.code : '2b50';
      const customUrl = 'customUrl' in s && typeof s.customUrl === 'string' ? s.customUrl : '';
      return {
        id: s.id,
        label: s.label,
        emoji: s.emoji,
        motion: s.motion,
        packId: pack.id,
        packName: pack.name,
        url: customUrl || notoAnim(code),
      };
    }),
  }));

  app.get('/api/stickers/catalog', (_req: Request, res: Response) => {
    res.json({ packs: STICKER_PACKS });
  });

  app.get('/api/stickers/search', (req: Request, res: Response) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    const all = STICKER_PACKS.flatMap((p) => p.stickers);
    const items = q
      ? all.filter(
          (s) =>
            s.label.toLowerCase().includes(q) ||
            s.packName.toLowerCase().includes(q) ||
            s.emoji.includes(q)
        )
      : all;
    res.json({ stickers: items });
  });

  const httpServer = http.createServer(app);

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const isHmrDisabled = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        hmr: isHmrDisabled ? false : { server: httpServer },
        ws: { server: httpServer },
        watch: isHmrDisabled ? null : {},
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req: Request, res: Response) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Mirex server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
