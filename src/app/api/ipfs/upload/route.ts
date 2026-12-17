import { NextResponse } from "next/server";
import { requireUser } from "@/lib/server";

const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB

export async function POST(request: Request) {
  const user = await requireUser(request);
  if (user instanceof NextResponse) return user;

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
