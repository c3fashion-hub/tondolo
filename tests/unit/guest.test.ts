import { test } from "node:test";
import assert from "node:assert/strict";
import { addEmailError, guestStartError, isGuest, keepPath, nameToSave, startingName } from "../../src/lib/guest.ts";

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

test("a guest's name: saved only when they type a new one", () => {
  assert.equal(startingName("You"), "");
  assert.equal(startingName("Ade"), "Ade");
  assert.equal(nameToSave("  Ade ", "You"), "Ade");
  assert.equal(nameToSave("", "You"), null);
  assert.equal(nameToSave("   ", "You"), null);
  assert.equal(nameToSave("Ade", "Ade"), null);
  assert.equal(nameToSave("x".repeat(80), "You")?.length, 60);
});
