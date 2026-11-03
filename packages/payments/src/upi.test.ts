import { test } from "node:test";
import assert from "node:assert/strict";
import jsQR from "jsqr";
import { createUpiPaymentQr, createUpiPaymentUri } from "./index.ts";

/** Rasterize the returned SVG's numeric horizontal runs for an independent decoder. */
function rasterize(svg: string) {
  const dimensions = /width="(\d+)" height="(\d+)" viewBox="0 0 (\d+) (\d+)"/.exec(svg);
  assert.ok(dimensions);
  const width = Number(dimensions[1]);
  assert.equal(width, Number(dimensions[2]));
  const units = Number(dimensions[3]);
  assert.equal(units, Number(dimensions[4]));
  const pitch = width / units;
  assert.ok(Number.isInteger(pitch));
  const pixels = new Uint8ClampedArray(width * width * 4);
  pixels.fill(255);
  const path = /<path d="([^"]+)" fill="#000"\/>/.exec(svg)?.[1];
  assert.ok(path);
  const runs = [...path.matchAll(/M(\d+) (\d+)h(\d+)v1h-(\d+)z/g)];
  assert.ok(runs.length > 0);
  assert.equal(runs.map(run => run[0]).join(""), path);
  for (const run of runs) {
    const x = Number(run[1]); const y = Number(run[2]); const length = Number(run[3]);
    assert.equal(length, Number(run[4]));
    assert.ok(x >= 4 && x + length <= units - 4 && y >= 4 && y < units - 4);
    for (let py = y * pitch; py < (y + 1) * pitch; py++) {
      for (let px = x * pitch; px < (x + length) * pitch; px++) {
        const offset = (py * width + px) * 4;
        pixels[offset] = 0; pixels[offset + 1] = 0; pixels[offset + 2] = 0;
      }
    }
  }
  return { pixels, width, units, pitch };
}

function decodedSvg(svg: string): string {
  const image = rasterize(svg);
  const decoded = jsQR(image.pixels, image.width, image.width, { inversionAttempts: "dontInvert" });
  assert.ok(decoded, "Independent QR decoder must read the returned SVG's rendered pixels");
  return decoded.data;
}

test("static UPI URI contains exactly the escaped payee and INR currency", () => {
  const uri = createUpiPaymentUri({ upiId: "  merchant@bank  ", payeeName: "  Test shop  " });
  assert.equal(uri, "upi://pay?pa=merchant%40bank&pn=Test%20shop&cu=INR");
  const parsed = new URL(uri);
  assert.equal(parsed.protocol, "upi:"); assert.equal(parsed.host, "pay");
  assert.deepEqual([...parsed.searchParams.entries()], [["pa", "merchant@bank"], ["pn", "Test shop"], ["cu", "INR"]]);
  assert.equal(parsed.searchParams.has("am"), false);
  assert.equal(parsed.searchParams.has("tr"), false);
});

test("rendered QR decodes to the generated URI and has a white four-module quiet zone", () => {
  const output = createUpiPaymentQr({ upiId: "merchant@bank", payeeName: "Test shop" });
  assert.equal(decodedSvg(output.svg), output.upiUri);
  assert.match(output.svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
  assert.match(output.svg, /shape-rendering="crispEdges"/);
  assert.match(output.svg, /<rect width="\d+" height="\d+" fill="#fff"\/>/);
  const { pixels, width, pitch } = rasterize(output.svg);
  assert.equal(pitch, 6);
  const border = pitch * 4;
  for (let y = 0; y < width; y++) for (let x = 0; x < width; x++) {
    if (x < border || y < border || x >= width - border || y >= width - border) {
      const start = (y * width + x) * 4;
      assert.equal(pixels[start], 255); assert.equal(pixels[start + 1], 255);
      assert.equal(pixels[start + 2], 255); assert.equal(pixels[start + 3], 255);
    }
  }
});

test("Unicode and markup-like payee names stay encoded data, without URI or SVG injection", () => {
  const payeeName = 'राम & Sons <svg onload="bad()"> &am=999 # 🛍️';
  const output = createUpiPaymentQr({ upiId: "merchant@bank", payeeName });
  const parsed = new URL(output.upiUri);
  assert.equal(parsed.searchParams.get("pn"), payeeName);
  assert.equal(parsed.searchParams.size, 3);
  assert.equal(parsed.hash, "");
  assert.equal(parsed.searchParams.has("am"), false);
  assert.equal(decodedSvg(output.svg), output.upiUri);
  assert.equal(output.svg.includes(payeeName), false);
  assert.equal(output.svg.includes("onload"), false);
  assert.equal(output.svg.includes("<script"), false);
  assert.equal(output.svg.includes("href"), false);
  assert.equal(output.svg.includes("&am="), false);
});

test("maximum supported VPA and multibyte payee name produce a decodable finite QR", () => {
  const upiId = `${"a".repeat(250)}@bank`;
  const payeeName = "界".repeat(200);
  assert.equal(upiId.length, 255);
  const output = createUpiPaymentQr({ upiId, payeeName });
  const parsed = new URL(output.upiUri);
  assert.equal(parsed.searchParams.get("pa"), upiId);
  assert.equal(parsed.searchParams.get("pn"), payeeName);
  assert.ok(output.svg.length < 1_000_000);
  assert.equal(decodedSvg(output.svg), output.upiUri);
});

test("the same payee generates identical output without platform state", () => {
  const input = { upiId: "merchant@bank", payeeName: "Test shop" };
  const before = { ...input };
  assert.deepEqual(createUpiPaymentQr(input), createUpiPaymentQr(input));
  assert.deepEqual(input, before);
});

test("invalid payee syntax and inputs beyond shared limits are rejected before QR generation", () => {
  for (const upiId of ["", "missing-at", "a@b?am=1", "a@b&am=1", "a@b#fragment", "a b@bank", `${"a".repeat(251)}@bank`]) {
    assert.throws(() => createUpiPaymentQr({ upiId, payeeName: "Test shop" }));
  }
  for (const payeeName of ["", " ", "x".repeat(201)]) {
    assert.throws(() => createUpiPaymentQr({ upiId: "merchant@bank", payeeName }));
  }
  const withUnexpectedAmount = { upiId: "merchant@bank", payeeName: "Test shop", amountPaise: 100 };
  assert.throws(() => createUpiPaymentQr(withUnexpectedAmount));
});
