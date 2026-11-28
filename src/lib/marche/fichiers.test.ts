import assert from "node:assert/strict";
import { test } from "node:test";
import { estImage, estPdf, formatDepuisOctets } from "./fichiers.ts";

const octets = (debut: number[] | string, total = 64) => {
  const b = new Uint8Array(total);
  const d = typeof debut === "string" ? [...debut].map((c) => c.charCodeAt(0)) : debut;
  b.set(d);
  return b;
};

test("format reconnu d'après le contenu, pas le nom", () => {
  assert.equal(formatDepuisOctets(octets([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])), "image/png");
  assert.equal(formatDepuisOctets(octets([0xff, 0xd8, 0xff, 0xe0])), "image/jpeg");
  assert.equal(formatDepuisOctets(octets("RIFF\u0000\u0000\u0000\u0000WEBPVP8 ")), "image/webp");
  assert.equal(formatDepuisOctets(octets("%PDF-1.7\n%âãÏÓ")), "application/pdf");
  assert.equal(formatDepuisOctets(octets("GIF89a")), null);
  assert.equal(formatDepuisOctets(octets("<html><body>%PDF-")), "application/pdf"); // contrôlé ensuite par la lecture du PDF
  assert.equal(formatDepuisOctets(octets("<script>alert(1)</script>")), null);
  assert.equal(formatDepuisOctets(new Uint8Array(4)), null);
  assert.ok(estPdf("application/pdf") && !estImage("application/pdf") && estImage("image/webp"));
});
