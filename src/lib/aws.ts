import { S3Client, PutObjectCommand, GetObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { TextractClient, DetectDocumentTextCommand } from "@aws-sdk/client-textract";
import { BedrockRuntimeClient, InvokeModelCommand } from "@aws-sdk/client-bedrock-runtime";
import { SESClient, SendEmailCommand } from "@aws-sdk/client-ses";
import { SNSClient, PublishCommand } from "@aws-sdk/client-sns";

function getAwsRegion(): string {
  return process.env.AWS_REGION?.trim() || "ap-south-1";
}

function getAwsCredentials() {
  const accessKeyId = process.env.AWS_ACCESS_KEY_ID?.trim();
  const secretAccessKey = process.env.AWS_SECRET_ACCESS_KEY?.trim();
  if (!accessKeyId || !secretAccessKey) return null;
  return { accessKeyId, secretAccessKey };
}

export function isAwsIamConfigured(): boolean {
  return Boolean(getAwsCredentials());
}

export function isS3Configured(): boolean {
  return Boolean(isAwsIamConfigured() && process.env.S3_BUCKET?.trim());
}

export function isBedrockConfigured(): boolean {
  const hasAuth = Boolean(isAwsIamConfigured() || process.env.AWS_BEARER_TOKEN_BEDROCK?.trim());
  const hasModel = Boolean(process.env.BEDROCK_MODEL_ID?.trim());
  return hasAuth && hasModel;
}

export function isSesConfigured(): boolean {
  return Boolean(isAwsIamConfigured() && process.env.SES_FROM_EMAIL?.trim());
}

export async function getAppealPresignedUrl(key: string, expiresInSeconds = 3600): Promise<string> {
  const creds = getAwsCredentials();
  const bucket = process.env.S3_BUCKET?.trim();
  if (!creds || !bucket) {
    throw new Error("S3_BUCKET and AWS credentials are not configured.");
  }
  const s3 = new S3Client({ region: getAwsRegion(), credentials: creds });
  return getSignedUrl(
    s3,
    new GetObjectCommand({ Bucket: bucket, Key: key }),
    { expiresIn: expiresInSeconds }
  );
}

export async function uploadAppealToS3(params: {
  buffer: Buffer;
  fileName: string;
  contentType: string;
}): Promise<{ key: string; url: string; bucket: string }> {
  const creds = getAwsCredentials();
  const bucket = process.env.S3_BUCKET?.trim();
  if (!creds || !bucket) {
    throw new Error("S3_BUCKET and AWS credentials are not configured.");
  }
  const region = getAwsRegion();
  const safeName = params.fileName.replace(/[^a-zA-Z0-9._-]/g, "_");
  const key = `appeals/${Date.now()}-${safeName}`;

  const s3 = new S3Client({ region, credentials: creds });
  await s3.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: params.buffer,
      ContentType: params.contentType || "application/octet-stream",
    })
  );

  const presignedUrl = await getSignedUrl(
    s3,
    new GetObjectCommand({ Bucket: bucket, Key: key }),
    { expiresIn: 3600 }
  );

  return {
    key,
    bucket,
    url: presignedUrl,
  };
}

export async function extractTextWithTextract(bytes: Uint8Array): Promise<string> {
  const creds = getAwsCredentials();
  if (!creds) {
    throw new Error("AWS credentials are not configured for Textract.");
  }
  const client = new TextractClient({ region: getAwsRegion(), credentials: creds });
  const res = await client.send(
    new DetectDocumentTextCommand({
      Document: { Bytes: bytes },
    })
  );
  return (res.Blocks || [])
    .filter((b) => b.BlockType === "LINE" && b.Text)
    .map((b) => b.Text)
    .join("\n");
}

export async function invokeBedrockNovaLite(params: {
  prompt: string;
  systemPrompt?: string;
  maxTokens?: number;
}): Promise<string> {
  const modelId = process.env.BEDROCK_MODEL_ID?.trim() || "apac.amazon.nova-lite-v1:0";
  const region = getAwsRegion();
  const body = {
    ...(params.systemPrompt ? { system: [{ text: params.systemPrompt }] } : {}),
    messages: [
      {
        role: "user",
        content: [{ text: params.prompt }],
      },
    ],
    inferenceConfig: {
      maxTokens: params.maxTokens ?? 700,
      temperature: 0.2,
    },
  };

  const bearerToken = process.env.AWS_BEARER_TOKEN_BEDROCK?.trim();
  const creds = getAwsCredentials();

  if (bearerToken && !creds) {
    const res = await fetch(
      `https://bedrock-runtime.${region}.amazonaws.com/model/${encodeURIComponent(modelId)}/invoke`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${bearerToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      }
    );
    if (!res.ok) {
      throw new Error(`Bedrock bearer invocation failed (${res.status})`);
    }
    const json = (await res.json()) as { output?: { message?: { content?: { text?: string }[] } } };
    return json.output?.message?.content?.[0]?.text?.trim() || "";
  }

  if (!creds) {
    throw new Error("AWS Bedrock credentials are not configured.");
  }

  const client = new BedrockRuntimeClient({ region, credentials: creds });
  const response = await client.send(
    new InvokeModelCommand({
      modelId,
      contentType: "application/json",
      accept: "application/json",
      body: JSON.stringify(body),
    })
  );
  const decoded = JSON.parse(new TextDecoder().decode(response.body)) as {
    output?: { message?: { content?: { text?: string }[] } };
  };
  return decoded.output?.message?.content?.[0]?.text?.trim() || "";
}

export async function embedWithTitanV2(text: string): Promise<number[]> {
  const creds = getAwsCredentials();
  if (!creds) throw new Error("AWS credentials are not configured for Titan Embeddings.");
  const client = new BedrockRuntimeClient({ region: getAwsRegion(), credentials: creds });
  const response = await client.send(
    new InvokeModelCommand({
      modelId: "amazon.titan-embed-text-v2:0",
      contentType: "application/json",
      accept: "application/json",
      body: JSON.stringify({ inputText: text.slice(0, 8000), dimensions: 512, normalize: true }),
    })
  );
  const decoded = JSON.parse(new TextDecoder().decode(response.body)) as { embedding?: number[] };
  return Array.isArray(decoded.embedding) ? decoded.embedding : [];
}

export async function sendSesEmail(params: {
  to: string;
  subject: string;
  html: string;
}): Promise<{ messageId?: string }> {
  const creds = getAwsCredentials();
  const from = process.env.SES_FROM_EMAIL?.trim();
  if (!creds || !from) {
    throw new Error("SES_FROM_EMAIL and AWS credentials are not configured.");
  }
  const client = new SESClient({ region: getAwsRegion(), credentials: creds });
  const res = await client.send(
    new SendEmailCommand({
      Source: from,
      Destination: { ToAddresses: [params.to] },
      Message: {
        Subject: { Data: params.subject, Charset: "UTF-8" },
        Body: { Html: { Data: params.html, Charset: "UTF-8" } },
      },
    })
  );
  return { messageId: res.MessageId };
}

export async function sendSnsSms(params: {
  phoneNumber: string;
  message: string;
}): Promise<{ messageId?: string }> {
  const creds = getAwsCredentials();
  if (!creds) {
    throw new Error("AWS credentials are not configured for SNS SMS.");
  }
  const client = new SNSClient({ region: getAwsRegion(), credentials: creds });
  const res = await client.send(
    new PublishCommand({
      PhoneNumber: params.phoneNumber,
      Message: params.message,
    })
  );
  return { messageId: res.MessageId };
}
