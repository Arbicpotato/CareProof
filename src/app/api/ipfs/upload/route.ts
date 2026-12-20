import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { requireUser } from "@/lib/server";

const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB

export async function POST(request: Request) {
  const user = await requireUser(request);
  if (user instanceof NextResponse) return user;

  const s3Bucket = process.env.AWS_S3_BUCKET?.trim();
  const s3Endpoint = process.env.AWS_S3_ENDPOINT?.trim();
  if (s3Endpoint && !s3Bucket) {
    return NextResponse.json(
      { error: "AWS_S3_BUCKET is required when AWS_S3_ENDPOINT is configured." },
      { status: 500 }
    );
  }

  const pinataJwt = process.env.PINATA_JWT?.trim();
  if (!pinataJwt || pinataJwt === "mock-jwt-presentation-bypass") {
    return NextResponse.json(
      { error: "PINATA_JWT is not configured on the server." },
      { status: 500 }
    );
  }

  try {
    const incoming = await request.formData();
    const file = incoming.get("file");

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "Missing multipart file field 'file'." },
        { status: 400 }
      );
    }

    if (file.size === 0 || file.size > MAX_FILE_SIZE_BYTES) {
      return NextResponse.json(
        { error: "File size must be between 1 byte and 10 MB." },
        { status: 400 }
      );
    }

    const forwardForm = new FormData();
    forwardForm.append("file", file, file.name);

    const pinataRes = await fetch("https://api.pinata.cloud/pinning/pinFileToIPFS", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${pinataJwt}`,
      },
      body: forwardForm,
    });

    if (!pinataRes.ok) {
      const errorText = await pinataRes.text();
      console.error("Pinata upload rejected:", errorText);
      return NextResponse.json(
        { error: "IPFS gateway rejected upload." },
        { status: 502 }
      );
    }

    const result = (await pinataRes.json()) as { IpfsHash?: string };
    if (!result.IpfsHash) {
      return NextResponse.json(
        { error: "Invalid response from IPFS gateway." },
        { status: 502 }
      );
    }

    let s3Key: string | undefined;
    if (s3Bucket) {
      const s3 = new S3Client({
        region: process.env.AWS_REGION?.trim() || "us-east-1",
        ...(s3Endpoint
          ? {
              endpoint: s3Endpoint,
              forcePathStyle: true,
              credentials: {
                accessKeyId: process.env.AWS_ACCESS_KEY_ID?.trim() || "test",
                secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY?.trim() || "test",
              },
            }
          : {}),
      });

      s3Key = `${user.uid}/${randomUUID()}`;
      try {
        await s3.send(
          new PutObjectCommand({
            Bucket: s3Bucket,
            Key: s3Key,
            Body: Buffer.from(await file.arrayBuffer()),
            ContentType: file.type || "application/octet-stream",
          })
        );
      } catch (err) {
        console.error("S3 upload failed after IPFS upload succeeded:", err);
        return NextResponse.json(
          { error: "IPFS upload succeeded, but S3 storage failed." },
          { status: 502 }
        );
      } finally {
        s3.destroy();
      }
    }

    return NextResponse.json({
      cid: result.IpfsHash,
      url: `https://gateway.pinata.cloud/ipfs/${result.IpfsHash}`,
      ...(s3Key ? { s3Key } : {}),
    });
  } catch (err) {
    console.error("IPFS upload error:", err);
    return NextResponse.json(
      { error: "Failed to upload file to IPFS." },
      { status: 500 }
    );
  }
}
