const test = require("node:test");
const assert = require("node:assert/strict");
const { User } = require("../dist/models/User");
test("actual Mongoose 9 save middleware hashes passwords and preserves unchanged hashes", async () => {
  const account = new User({
    name: "Numeric middleware fixture",
    email: "middleware@example.test",
    password: "local-unit-password",
  });
  await account.schema.s.hooks.execPre("save", account, []);
  assert.notEqual(account.password, "local-unit-password");
  assert.equal(await account.matchPassword("local-unit-password"), true);
  assert.equal(await account.matchPassword("incorrect"), false);
  const hash = account.password;
  account.unmarkModified("password");
  await account.schema.s.hooks.execPre("save", account, []);
  assert.equal(account.password, hash);
  const firebaseOnly = new User({
    name: "Firebase-only fixture",
    firebaseUid: "local-unit-id",
  });
  await firebaseOnly.schema.s.hooks.execPre("save", firebaseOnly, []);
  assert.equal(await firebaseOnly.matchPassword("anything"), false);
});
