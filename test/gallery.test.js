"use strict";

/**
 * Offline tests for the gallery normalizers (src/imgur-gallery.js).
 * Fixtures are real Imgur responses captured live 2026-11-30 from the
 * anonymous .json endpoints - no network is needed to run these.
 * Upstream fetching itself (listFeed/searchGallery/getItem) is exercised
 * against the live site by the manual test run, not here.
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const fixtures = require("./fixtures.json");
const g = require("../src/imgur-gallery");

test("normalizeItem: album feed item (cover is a video, feed says animated:false)", () => {
  const item = g.normalizeItem(fixtures.feed_album);
  assert.equal(item.id, "oal3jeD");
  assert.equal(item.account, "rainbowcrab95772");
  assert.equal(item.is_album, true);
  assert.equal(item.num_images, 1);
  assert.equal(item.points, 377);
  assert.equal(item.ups, 391);
  assert.equal(item.downs, 14);
  assert.equal(item.views, 7612); // feed sends views as a string
  assert.equal(typeof item.views, "number");
  assert.equal(item.comment_count, 31);
  assert.equal(item.favorite_count, 61);
  assert.equal(item.nsfw, false);
  assert.equal(item.gallery_url, "https://imgur.com/gallery/oal3jeD");
  assert.equal(item.datetime, "2026-11-30T03:53:05.000Z");
  // cover: poster jpg + thumb exist even though the real media is mp4
  assert.equal(item.cover.id, "lzz2Obq");
  assert.equal(item.cover.thumb, "https://i.imgur.com/lzz2Obqb.jpg");
  assert.equal(item.cover.link, "https://i.imgur.com/lzz2Obq.jpg");
  assert.equal(item.cover.animated, null); // feed cannot tell - detail can
});

test("normalizeItem: titled item keeps its title and empty titles stay empty", () => {
  const titled = g.normalizeItem(fixtures.feed_titled);
  assert.equal(titled.title, "We’re officially friends");
  assert.equal(titled.account, "KittensForDays");
  const untitled = g.normalizeItem(fixtures.feed_album);
  assert.equal(untitled.title, "");
});

test("normalizeItem: galleryTags become real tags with subscriber counts", () => {
  const tags = g.normalizeItem({
    ...fixtures.feed_album,
    galleryTags: fixtures.feed_tagged_tags,
  }).tags;
  assert.equal(tags.length, 5);
  const aww = tags.find((t) => t.tag === "aww");
  assert.equal(aww.display, "aww");
  assert.equal(aww.subscribers, 3756020);
  assert.equal(aww.images, 698877);
  assert.equal(aww.description, "The cutest and most adorable things on the internet");
  assert.equal(aww.accent, "60AEBB");
  assert.equal(aww.background, "https://i.imgur.com/avRBRpNb.jpg");
  const dog = tags.find((t) => t.tag === "dog");
  assert.equal(dog.description, "human's best friend");
});

test("normalizeDetail: album detail exposes the playable mp4, not the jpg", () => {
  const item = g.normalizeDetail(fixtures.detail_album);
  assert.equal(item.images.length, 1);
  const img = item.images[0];
  assert.equal(img.id, "lzz2Obq");
  assert.equal(img.animated, true);
  assert.equal(img.looping, true);
  assert.equal(img.has_sound, true);
  assert.equal(img.width, 478);
  assert.equal(img.height, 854);
  assert.equal(img.size_bytes, 4709356);
  assert.equal(img.link, "https://i.imgur.com/lzz2Obq.mp4");
  assert.equal(img.poster, "https://i.imgur.com/lzz2Obq.jpg");
  assert.equal(img.mp4, "https://i.imgur.com/lzz2Obq.mp4");
  assert.equal(img.thumb, "https://i.imgur.com/lzz2Obqb.jpg");
});

test("normalizeDetail: single animated gif -> mp4 link, gif kept as image_link", () => {
  const item = g.normalizeDetail(fixtures.detail_single);
  assert.equal(item.is_album, false);
  assert.equal(item.images.length, 1);
  const img = item.images[0];
  assert.equal(img.id, "UXCBWlW");
  assert.equal(img.animated, true);
  assert.equal(img.ext, ".gif");
  assert.equal(img.link, "https://i.imgur.com/UXCBWlW.mp4");
  assert.equal(img.image_link, "https://i.imgur.com/UXCBWlW.gif");
  assert.equal(img.poster, "https://i.imgur.com/UXCBWlW.jpg");
});

test("normalizeTag: numbers are numbers, missing metadata is null", () => {
  const tag = g.normalizeTag(fixtures.feed_tagged_tags[4]); // panko, sparse metadata
  assert.equal(tag.tag, "panko");
  assert.equal(tag.subscribers, 636);
  assert.equal(tag.description, null);
  assert.equal(tag.accent, null);
  assert.equal(tag.background, "https://i.imgur.com/A2MU7ECb.jpg");
});

test("validators", () => {
  assert.equal(g.isValidSort("hot"), true);
  assert.equal(g.isValidSort("top"), true);
  assert.equal(g.isValidSort("random"), true);
  assert.equal(g.isValidSort("viral"), false);
  assert.equal(g.isValidWindow("day"), true);
  assert.equal(g.isValidWindow("all"), true);
  assert.equal(g.isValidWindow("hour"), false);
  assert.equal(g.isValidSearchSort("score"), true);
  assert.equal(g.isValidSearchSort("time"), true);
  assert.equal(g.isValidSearchSort("views"), false);
  assert.equal(g.isGalleryHash("oal3jeD"), true);
  assert.equal(g.isGalleryHash("UXCBWlW"), true);
  assert.equal(g.isGalleryHash("../../../etc"), false);
  assert.equal(g.isGalleryHash("ab"), false);
  assert.equal(g.isGalleryHash(""), false);
  assert.equal(g.isGalleryHash(null), false);
});
