import { test } from "node:test";
import assert from "node:assert/strict";
import { addEmailError, guestStartError, isGuest, keepPath } from "../../src/lib/guest.ts";

test("a guest is a signed-in person without an email (an anonymous user)", () => {
  assert.equal(isGuest({ is_anonymous: true }), true);
  assert.equal(isGuest({ is_anonymous: false }), false);
  assert.equal(isGuest({}), false);
  assert.equal(isGuest(null), false);
  assert.equal(keepPath("abc"), "/w/abc/keep");
});

test("adding an email explains each refusal plainly", () => {
  assert.match(addEmailError("email_exists"), /already has a Tondolo account/);
  assert.match(addEmailError(undefined, 429), /Wait a minute/);
  assert.match(addEmailError("anything"), /couldn't send the email/);
});

test("starting without an email explains when it isn't possible", () => {
  assert.match(guestStartError("anonymous_provider_disabled"), /isn't switched on yet/);
  assert.match(guestStartError(undefined, 429), /Try again later/);
  assert.match(guestStartError("x"), /Try again/);
});
