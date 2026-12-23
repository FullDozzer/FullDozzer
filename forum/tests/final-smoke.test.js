import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";

const root = path.resolve(process.cwd());
const requiredEndpoints = [
  "getProfile.js",
  "updateProfile.js",
  "uploadAvatar.js",
  "deleteAvatar.js",
  "followUser.js",
  "unfollowUser.js",
  "blockUser.js",
  "unblockUser.js",
  "getNotifications.js",
  "markNotificationRead.js",
  "getReports.js",
  "resolveReport.js",
  "getMigrationPreview.js",
  "getCollegeGroups.js",
  "setCollegeGroup.js",
  "getStudyMaterials.js",
  "submitStudyMaterial.js",
  "getStudyMaterialQueue.js",
  "moderateStudyMaterial.js",
];

for (const endpoint of requiredEndpoints) {
  assert.ok(
    fs.existsSync(path.join(root, "tgcloud", "endpoints", endpoint)),
    `Missing endpoint: ${endpoint}`,
  );
}

const app = fs.readFileSync(path.join(root, "src", "App.jsx"), "utf8");
const styles = fs.readFileSync(path.join(root, "src", "styles.css"), "utf8");
const schema = fs.readFileSync(path.join(root, "tgcloud", "schema.js"), "utf8");

assert.match(app, /active === "user"/);
assert.match(app, /active === "notifications"/);
assert.match(app, /active === "admin"/);
assert.match(app, /uploadAvatar/);
assert.match(app, /voteInPoll/);
assert.match(app, /BackButton/);
assert.match(app, /event\.key !== "Escape"/);
assert.match(app, /profile-stats/);
assert.match(app, /openSocialList/);
assert.match(app, /getFeed", \{ scope: "author"/);
assert.match(app, /active === "materials"/);
assert.match(app, /submitStudyMaterial/);
assert.match(app, /setCollegeGroup/);
assert.match(styles, /html\[data-theme="dark"\]/);
assert.match(schema, /export const users/);
assert.match(schema, /export const publicProfiles/);
assert.match(schema, /export const follows/);
assert.match(schema, /export const blocks/);
assert.match(schema, /export const studyMaterials/);
assert.match(schema, /collegeGroupId: integer/);
const { COLLEGE_GROUPS } = await import("../tgcloud/lib/collegeGroups.js");
assert.equal(COLLEGE_GROUPS.length, 73);
assert.equal(new Set(COLLEGE_GROUPS.map((group) => group.id)).size, 73);

const getFeed = fs.readFileSync(path.join(root, "tgcloud", "endpoints", "getFeed.js"), "utf8");
const getBookmarks = fs.readFileSync(path.join(root, "tgcloud", "endpoints", "getBookmarks.js"), "utf8");
assert.match(getFeed, /profileVisibility === 'followers'/);
assert.match(getBookmarks, /profileVisibility === 'followers'/);
for (const endpoint of ["getFollowers.js", "getFollowing.js", "getFollowRequests.js", "getBlockedUsers.js"]) {
  const source = fs.readFileSync(path.join(root, "tgcloud", "endpoints", endpoint), "utf8");
  assert.doesNotMatch(source, /\.leftJoin\(/);
  assert.match(source, /inArray/);
}

console.log("Final smoke checks passed.");
