import { test } from "node:test";
import assert from "node:assert/strict";
import { SignatureV4 } from "@smithy/signature-v4";
import { HttpRequest } from "@smithy/core/protocols";
import { Hash } from "@smithy/core/serde";
import { signPart } from "../worker/sign.ts";
test("R2 multipart SigV4 matches the AWS reference signer", async () => {
  const now = new Date("2026-12-02T12:00:00Z"),
    checksum = "a".repeat(43) + "=";
  const options = {
    account: "mock-account",
    accessKey: "mock-access",
    secret: "mock-secret",
    bucket: "wtrb-media-private-production",
    key: "studio-assets/uuid/film.mp4",
    uploadId: "upload+/=",
    part: 1,
    size: 100,
    checksum,
    now,
  };
  const own = new URL(await signPart(options));
  const signer = new SignatureV4({
    credentials: {
      accessKeyId: options.accessKey,
      secretAccessKey: options.secret,
    },
    region: "auto",
    service: "s3",
    sha256: Hash.bind(null, "sha256"),
    applyChecksum: false,
  });
  const signed = await signer.presign(
    new HttpRequest({
      method: "PUT",
      protocol: "https:",
      hostname: own.hostname,
      path: own.pathname,
      headers: {
        "x-amz-content-sha256": "UNSIGNED-PAYLOAD",
        host: own.hostname,
        "content-length": "100",
        "x-amz-checksum-sha256": checksum,
      },
      query: { partNumber: "1", uploadId: options.uploadId },
    }),
    {
      signingDate: now,
      expiresIn: 180,
      unhoistableHeaders: new Set(["x-amz-checksum-sha256"]),
    },
  );
  assert.equal(
    own.searchParams.get("X-Amz-Signature"),
    signed.query!["X-Amz-Signature"],
  );
  assert.equal(own.searchParams.get("X-Amz-Expires"), "180");
  assert.ok(!own.toString().includes(options.secret));
});
