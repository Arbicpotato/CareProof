import { NextResponse } from "next/server";
import { requireUser } from "@/lib/server";
import { getAppealPresignedUrl, isS3Configured, uploadAppealToS3 } from "@/lib/aws";

export async function GET(request: Request) {
  const user = await requireUser(request);
  if (user instanceof NextResponse) return user;

  const { searchParams } = new URL(request.url);
  const key = searchParams.get("key")?.trim() || "";
  if (!key || !key.startsWith("appeals/")) {
    return NextResponse.json({ error: "Valid S3 appeals/* key is required." }, { status: 400 });
  }
  if (!isS3Configured()) {
    return NextResponse.json({ error: "AWS S3 is not configured." }, { status: 503 });
  }
  try {
    const url = await getAppealPresignedUrl(key, 3600);
    return NextResponse.json({ key, url, expiresInSeconds: 3600 });
  } catch (err) {
    console.error("Failed to generate presigned URL:", err);
    return NextResponse.json({ error: "Could not generate download link." }, { status: 500 });
  }
}

const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB

export async function POST(request: Request) {
  const user = await requireUser(request);
  if (user instanceof NextResponse) return user;

  const pinataJwt = process.env.PINATA_JWT?.trim();
  const hasPinata = Boolean(pinataJwt && pinataJwt !== "mock-jwt-presentation-bypass");
  const hasS3 = isS3Configured();

  if (!hasPinata && !hasS3) {
    return NextResponse.json(
      { error: "Neither PINATA_JWT nor AWS S3 (S3_BUCKET + AWS credentials) is configured on the server." },
      { status: 503 }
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

    if (!hasPinata && hasS3) {
      const arrayBuf = await file.arrayBuffer();
      const s3Res = await uploadAppealToS3({
        buffer: Buffer.from(arrayBuf),
        fileName: file.name,
        contentType: file.type || "application/octet-stream",
      });
      return NextResponse.json({
        cid: s3Res.key,
        url: s3Res.url,
        storage: "aws-s3",
      });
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

    return NextResponse.json({
      cid: result.IpfsHash,
      url: `https://gateway.pinata.cloud/ipfs/${result.IpfsHash}`,
    });
  } catch (err) {
    console.error("IPFS upload error:", err);
    return NextResponse.json(
      { error: "Failed to upload file to IPFS." },
      { status: 500 }
    );
  }
}
