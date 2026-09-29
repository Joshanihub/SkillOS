# Founder private-media setup

The Knowledge Feed accepts photos and voice notes through direct, short-lived
uploads to a private Cloudflare R2 bucket. The browser uploads the selected file
straight to R2; it never receives an R2 credential. A server-side Inngest worker
later reads the private object and sends it to OpenAI for extraction.

## Required providers

- **Cloudflare R2** is the implemented storage provider. It supports S3
  presigned uploads, keeps media out of the Next.js request path, and avoids an
  application-server bandwidth bill. Create a dedicated bucket and a dedicated
  API token scoped to that bucket's Object Read and Object Write permissions.
- **OpenAI** is the implemented extraction provider. `gpt-transcribe` handles
  voice notes; `OPENAI_VISION_MODEL` (default `gpt-4.1-mini`) handles photos via
  the Responses API. This uses the existing `OPENAI_API_KEY`.
- **Tavily** remains the URL/video extraction provider. It is unrelated to
  photo or voice-note processing.

Vercel Blob private storage is a reasonable lower-operations alternative if the
platform stays entirely on Vercel. It is not wired in here: mixing storage
providers without an abstraction would complicate retrieval and deletion paths.

## Server environment

Set the following as server-side production and preview environment variables:

```dotenv
R2_ACCOUNT_ID=your-cloudflare-account-id
R2_ACCESS_KEY_ID=your-bucket-scoped-access-key
R2_SECRET_ACCESS_KEY=your-bucket-scoped-secret
R2_BUCKET_NAME=SkillOS Labs Inc-founder-media
OPENAI_API_KEY=your-openai-server-key
OPENAI_VISION_MODEL=gpt-4.1-mini
```

Never prefix these variables with `NEXT_PUBLIC_`. Rotate the R2 token if it is
ever exposed. The application gives browsers only a five-minute object-specific
PUT URL, never an R2 credential or a media read URL.

## R2 CORS

Replace `https://your-production-domain.example` with the actual web origin.
Add `http://localhost:3000` only for local development, and remove it from
production configuration if it is no longer needed.

```json
[
  {
    "AllowedOrigins": ["https://your-production-domain.example", "http://localhost:3000"],
    "AllowedMethods": ["PUT"],
    "AllowedHeaders": ["content-type"],
    "ExposeHeaders": [],
    "MaxAgeSeconds": 300
  }
]
```

## Operational checks

1. Apply the migration with `.\node_modules\.bin\prisma.ps1 migrate deploy`.
   The existing Neon database has already been baselined; see
   [`prisma/BASELINE_NEON.md`](prisma/BASELINE_NEON.md) before changing migration history.
2. Deploy the environment variables and Inngest route together.
3. Upload a small JPEG and a short WAV or MP3 from `/dashboard/knowledge/feed`.
4. Confirm each item reaches `ready` without showing a media URL, and verify the
   extracted text remains only in that owner’s feed.
5. Review storage lifecycle rules. This build deliberately retains source media
   after extraction so a founder can audit it; set a bucket lifecycle retention
   period only after agreeing on the product’s deletion policy.

## Failure states

- Missing R2 or OpenAI configuration: the intake request returns `503` and no
  media item is created.
- Browser PUT blocked by CORS: the UI reports the upload failed; the pending
  receipt is not sent for extraction.
- Object metadata differs from its signed intake receipt: extraction is refused.
- OpenAI extraction failure: the receipt becomes `failed`; it never fabricates
  a transcript or image description.
