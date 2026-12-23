import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { resizeImageFile } from "../src/lib/image.js";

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
  "searchUsers.js",
  "updatePrefix.js",
  "assignRole.js",
  "assignPrefix.js",
  "removePrefix.js",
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
assert.match(app, /saveManagedRole/);
assert.match(app, /updatePrefix/);
assert.match(app, /MAX_POST_IMAGE_DATA_URL_LENGTH/);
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

const previousGlobals = new Map(
  ["FileReader", "Image", "document"].map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
);
const imageEncodings = [];
try {
  globalThis.FileReader = class {
    readAsDataURL() {
      this.result = "data:image/jpeg;base64,AAAA";
      this.onload();
    }
  };
  globalThis.Image = class {
    width = 1600;
    height = 1200;
    set src(_value) {
      this.onload();
    }
  };
  globalThis.document = {
    createElement: () => ({
      width: 0,
      height: 0,
      getContext: () => ({ drawImage() {} }),
      toDataURL(_format, quality) {
        imageEncodings.push({ width: this.width, height: this.height, quality });
        return `data:image/webp;base64,${"a".repeat(Math.ceil(this.width * this.height * quality / 50))}`;
      },
    }),
  };
  const compressed = await resizeImageFile({}, 1200, 8500);
  assert.ok(compressed.length <= 8500);
  assert.ok(imageEncodings.length > 1);
  assert.ok(imageEncodings.some((encoding) => encoding.width < 1200));
  await assert.rejects(
    resizeImageFile({}, 1200, 24),
    /Фото слишком большое/,
  );
} finally {
  for (const [key, descriptor] of previousGlobals) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else delete globalThis[key];
  }
}

const getFeed = fs.readFileSync(path.join(root, "tgcloud", "endpoints", "getFeed.js"), "utf8");
const getBookmarks = fs.readFileSync(path.join(root, "tgcloud", "endpoints", "getBookmarks.js"), "utf8");
const uploadAvatar = fs.readFileSync(path.join(root, "tgcloud", "endpoints", "uploadAvatar.js"), "utf8");
const createPost = fs.readFileSync(path.join(root, "tgcloud", "endpoints", "createPost.js"), "utf8");
const assignRole = fs.readFileSync(path.join(root, "tgcloud", "endpoints", "assignRole.js"), "utf8");
const searchUsers = fs.readFileSync(path.join(root, "tgcloud", "endpoints", "searchUsers.js"), "utf8");
assert.match(assignRole, /requireRole\(actorId, \['owner', 'admin'\]\)/);
assert.match(assignRole, /targetRole === 'admin' \|\| role === 'admin'/);
assert.match(searchUsers, /requireRole\(actorId, \['owner', 'admin', 'moderator'\]\)/);
assert.match(uploadAvatar, /dataUrl\.length > 150_000/);
assert.match(createPost, /mediaUrl\.length > 400_000/);
assert.match(getFeed, /profileVisibility === 'followers'/);
assert.match(getBookmarks, /profileVisibility === 'followers'/);
for (const endpoint of ["getFollowers.js", "getFollowing.js", "getFollowRequests.js", "getBlockedUsers.js"]) {
  const source = fs.readFileSync(path.join(root, "tgcloud", "endpoints", endpoint), "utf8");
  assert.doesNotMatch(source, /\.leftJoin\(/);
  assert.match(source, /inArray/);
}

console.log("Final smoke checks passed.");
