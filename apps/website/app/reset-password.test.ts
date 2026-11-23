import assert from "node:assert/strict";
import test from "node:test";
import { resetMessage, resetToken, validateNewPassword } from "../lib/reset-password.ts";

const token = "0123456789abcdef".repeat(4);

test("reads only an exact 64-hex token from the fragment", () => {
  assert.equal(resetToken(`#token=${token}`), token);
  for (const hash of ["", "#token=", `#token=${token}x`, `#token=${token.toUpperCase()}`, `?token=${token}`, `#a=1&token=${token}`]) {
    assert.equal(resetToken(hash), undefined);
  }
});

test("validates the new password like the backend schema", () => {
  assert.deepEqual(validateNewPassword("Abcdef12", "Abcdef12"), {});
  assert.ok(validateNewPassword("abcdefgh", "abcdefgh").password);
  assert.ok(validateNewPassword("12345678", "12345678").password);
  assert.ok(validateNewPassword("Abc1", "Abc1").password);
  assert.ok(validateNewPassword(`${"a1".repeat(65)}`, `${"a1".repeat(65)}`).password);
  assert.ok(validateNewPassword("Abcdef12", "Abcdef13").confirmation);
});

test("maps failures without echoing server details", () => {
  assert.match(resetMessage(400, "BAD_REQUEST"), /hết hạn/);
  assert.match(resetMessage(429, "", "30"), /30 giây/);
  assert.match(resetMessage(500), /Không thể đổi mật khẩu/);
});
