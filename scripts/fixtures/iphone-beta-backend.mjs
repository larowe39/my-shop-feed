import assert from "node:assert/strict";
import { Buffer } from "node:buffer";

export const testerEmail = "tester@example.invalid";
export const testerPassword = "offline-fixture-only";
export const commerceCreatorId = "00000000-0000-4000-8000-000000000001";
export const commerceBuyerId = "00000000-0000-4000-8000-000000009001";
export const commerceBuyerEmail = "returning-buyer@example.invalid";
export const returnOtherCreatorEmail = "second-workshop-creator@example.invalid";
export const fixtureTitle = "Fixture Trail Pack";
export const fixtureReportDetails = "The listing has repeated text.";
export const fixtureAvatarPng = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGOQT1sAAAHNASZwADQdAAAAAElFTkSuQmCC", "base64",
);
const userId = commerceCreatorId;
export const productId = "00000000-0000-4000-8000-000000000002";
export const sellerId = "00000000-0000-4000-8000-000000000003";
export const otherFixtureTitle = "Fixture Trail Hat";
export const otherProductId ="00000000-0000-4000-8000-000000000004";
export const literalBrandFixtures = [
  { title: "Café Trail Bottle", brand: "Café & Field 100%", id: "00000000-0000-4000-8000-000000000091" },
  { title: "Studio Number Print", brand: "Studio %20", id: "00000000-0000-4000-8000-000000000092" },
];
const otherSellerId = "00000000-0000-4000-8000-000000000005";
export const sellerName = "Fixture Outfitters";
export const storePath = "/fixture-store/item?ref=penchant&campaign=smoke";

const user = {
  id: userId,
  aud: "authenticated",
  role: "authenticated",
  email: testerEmail,
  app_metadata: { provider: "email" },
  user_metadata: { full_name: "Fixture Tester" },
  created_at: "2026-01-01T00:00:00.000Z",
};

const readJson = async (request) => {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
};

const sendJson = (response, status, body) => {
  response.writeHead(status, { "Content-Type": "application/json" });
  response.end(JSON.stringify(body));
};

const accessToken = ["eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9", Buffer.from(
  JSON.stringify({ sub: userId, role: "authenticated", exp: 4102444800 }),
).toString("base64url"), "local-fixture-not-a-signature"].join(".");
const tokenForSignIn = (count) => count === 1 ? accessToken : `${accessToken}-reauth-${count}`;

const strictOnboardingExtras = [101, 102, 103].map((number, index) => ({
  id: "00000000-0000-4000-8000-" + String(number).padStart(12, "0"),
  title: `Fixture Onboarding Extra ${index + 1}`,
}));

export function makeBetaBackend({ privatePhoto, historyPhotos = false, searchBrowse = false, sellerAccent = false, sellerIndexTrial = false, guestOnboarding = false, savedCollection = false, savedActions = false, brandEncoding = false, savedOrder = false, discoveryRanking = false, commerceListingId = null, commercePhotoPaths = [], approvedSetupPhotos = false, photoOnlySetup = false, photoPilotLedger = null, stageCategoryLedger = null, commerceSocialPilot = false, communitySafetyPilot = false, secondWorkshopCreator = false, setupAccountBoundary = false, additionalBuyerSaveId = null } = {}) {
  const fixtureUser = privatePhoto ? { ...user, id: privatePhoto.owner } : user;
  const fixtureUserId = fixtureUser.id;
  const fixtureEmail = sellerIndexTrial ? "penchant-staging-search-viewer@example.com" : testerEmail;
  const state = {
    signIns: 0, saveWrites: 0, savedReads: 0, saved: false, shopClicks: 0,
    dwellEvents: [], feedImpressions: [],
    failNextSave: false, failSavedReads: false, failLikesReads: false, likeReads: 0, likeAttempts: 0, likeWrites: 0, liked: false,
    reportAttempts: 0, reportWrites: 0, reportEvents: 0, failNextReport: false,
    profileBio: "Fixture Bio", profileAvatarUrl: null, storedAvatarPath: null, avatarAttempts: 0,
    failProfileRead: false, profileSaveAttempts: 0, profileWrites: 0,
    failCatalog: false, emptyCatalog: false, hiddenCatalog: false, hiddenByStatusCatalog: false, catalogReads: 0,
    failSellerSearch: false, sellerSearchReads: 0,
    moderationPhotoVersion: 0, moderationPhotoReads: [], retryPhotoEnabled: false, retryPhotoReads: 0, retryPhotoFailures: 1,
    followingSeller: false, failFollowReads: false, failSellerProfile: false, failSellerCounts: false, failSellerFollowingList: false,
    followReads: 0, followAttempts: 0, followWrites: 0, unfollowWrites: 0,
    blocked: false, blockReads: 0, blockWrites: 0, unblockWrites: 0, failBlockReads: false, failNextBlockChange: false,
    invalidPasswords: 0, deletionAttempts: 0, accountDeleted: false, localSignOuts: 0,
    failNextLogout: false, logoutAttempts: 0,
  };
  const cafeSeller = { user_id: "00000000-0000-4000-8000-000000000071", display_name: "Café Noël", avatar_url: null, bio: "Seasonal goods" };
  const cafeImports = { user_id: "00000000-0000-4000-8000-000000000072", display_name: "Cafe Imports", avatar_url: null, bio: null };
  if (savedActions) Object.assign(state, { savedActionIds: [productId, otherProductId], savedDeleteAttempts: 0, savedDeletes: 0, restores: 0 });
  if (guestOnboarding) Object.assign(state, {
    onboardingProgress: null, onboardingCompletions: 0, onboardingCompletionAttempts: 0,
    onboardingProgressFailures: 0, failNextOnboardingProgress: false, failOnboardingCompletion: false, failEligibilityRead: false, failSetupStateRead: false,
  });
  if (sellerAccent) Object.assign(state, { accentReads: [], failAccentRead: false });
  const tasteEntityId = "00000000-0000-4000-8000-000000000081";
  const fixtureCanonical = "00000000-0000-4000-8000-000000000083";
  const issued = new Set();
  const buyerSessions = new Set();
  const secondWorkshopSessions = new Set();
  const buyer = { ...user, id: commerceBuyerId, email: commerceBuyerEmail,
    user_metadata: { full_name: "Fixture Returning Buyer" } };
  if (commerceListingId) Object.assign(state, {
    commerceBuyerSignIns: 0, commerceBuyerSaved: false, commerceBuyerSaveAttempts: 0,
    commerceBuyerSaves: 0, commerceBuyerSavedReads: 0, commerceBuyerShopClicks: 0,
    commerceBuyerRemoveAttempts: 0, commerceBuyerRemoves: 0, commerceBuyerUndos: 0,
    additionalBuyerSaved: false, additionalBuyerSaveWrites: 0, additionalBuyerRemoveWrites: 0, failBuyerSavedReads: false,
  });
  if (commerceSocialPilot) Object.assign(state, {
    commerceCreatorFollowing: false, commerceCreatorFollowAttempts: 0, commerceCreatorFollowWrites: 0,
    commerceCreatorFollowReads: 0, commerceCreatorUnfollowWrites: 0,
  });
  const expectSignedIn = (request) => assert.ok(issued.has(request.headers.authorization));
  async function handle(request, response, url) {
    const buyerRequest = !!commerceListingId && buyerSessions.has(request.headers.authorization);
    const secondWorkshopRequest = secondWorkshopSessions.has(request.headers.authorization);
    const userId = buyerRequest ? commerceBuyerId : secondWorkshopRequest ? sellerId : fixtureUserId;
    const method = request.method;
    const key = `${method} ${url.pathname}`;
    if ((photoPilotLedger || stageCategoryLedger) && method === "POST" && [
      "/rest/v1/rpc/new_ledger_request_id", "/rest/v1/rpc/accept_ledger_feedback",
    ].includes(url.pathname)) {
      if (!buyerRequest && !(stageCategoryLedger && issued.has(request.headers.authorization))) {
        sendJson(response, 401, { message: "Signed-in fixture session required" });
        return true;
      }
      const body = await readJson(request);
      const result = await (stageCategoryLedger || photoPilotLedger)({ isMint: url.pathname.endsWith("new_ledger_request_id"), body });
      sendJson(response, result.status, result.body);
      return true;
    }
    if (commerceSocialPilot && buyerRequest && url.pathname === "/rest/v1/user_follows") {
      expectSignedIn(request);
      const actorQuery = url.searchParams.get("follower_id");
      const targetQuery = url.searchParams.get("following_id");
      const creator = `eq.${commerceCreatorId}`;
      const viewer = `eq.${commerceBuyerId}`;
      if (method === "HEAD") {
        const count = state.commerceCreatorFollowing && (targetQuery === creator || actorQuery === viewer) ? 1 : 0;
        response.writeHead(200, { "Content-Range": `*/${count}` }).end();
        return true;
      }
      if (method === "GET") {
        if (targetQuery === creator) {
          sendJson(response, 200, state.commerceCreatorFollowing ? [{ follower_id: commerceBuyerId }] : []);
        } else if (actorQuery === creator) {
          sendJson(response, 200, []);
        } else {
          assert.equal(actorQuery, viewer);
          state.commerceCreatorFollowReads++;
          sendJson(response, 200, state.commerceCreatorFollowing ? [{ following_id: commerceCreatorId }] : []);
        }
        return true;
      }
      if (method === "POST") {
        assert.deepEqual(await readJson(request), { follower_id: commerceBuyerId, following_id: commerceCreatorId });
        if (++state.commerceCreatorFollowAttempts === 1) {
          sendJson(response, 503, { code: "fixture_follow_unavailable", message: "Try again." });
          return true;
        }
        assert.equal(state.commerceCreatorFollowing, false);
        state.commerceCreatorFollowing = true;
        state.commerceCreatorFollowWrites++;
        response.writeHead(201).end();
        return true;
      }
      if (method === "DELETE") {
        assert.equal(actorQuery, viewer);
        assert.equal(targetQuery, creator);
        assert.equal(state.commerceCreatorFollowing, true);
        state.commerceCreatorFollowing = false;
        state.commerceCreatorUnfollowWrites++;
        response.writeHead(204).end();
        return true;
      }
    }
    if (communitySafetyPilot && buyerRequest && url.pathname === "/rest/v1/seller_blocks") {
      expectSignedIn(request);
      if (method === "GET") {
        assert.equal(url.searchParams.get("viewer_id"), `eq.${commerceBuyerId}`);
        state.blockReads++;
        sendJson(response, 200, state.commerceCreatorBlocked ? [{ seller_id: commerceCreatorId }] : []);
        return true;
      }
      if (method === "POST") {
        assert.deepEqual(await readJson(request), { viewer_id: commerceBuyerId, seller_id: commerceCreatorId });
        assert.equal(state.commerceCreatorBlocked ?? false, false);
        state.commerceCreatorBlocked = true;
        state.blockWrites++;
        response.writeHead(201).end();
        return true;
      }
      if (method === "DELETE") {
        assert.equal(url.searchParams.get("viewer_id"), `eq.${commerceBuyerId}`);
        assert.equal(url.searchParams.get("seller_id"), `eq.${commerceCreatorId}`);
        assert.equal(state.commerceCreatorBlocked, true);
        state.commerceCreatorBlocked = false;
        state.unblockWrites++;
        response.writeHead(204).end();
        return true;
      }
    }
    const avatarPrefix = `/storage/v1/object/product-images/${userId}/avatar-`;
    const publicAvatarPrefix = `/storage/v1/object/public/product-images/${userId}/avatar-`;
    if (method === "POST" && url.pathname.startsWith(avatarPrefix)) {
      expectSignedIn(request);
      assert.match(url.pathname.slice(avatarPrefix.length), /^[0-9]+-[a-f0-9]+\.png$/);
      assert.equal(request.headers["content-type"], "image/png");
      const chunks = [];
      for await (const chunk of request) chunks.push(chunk);
      assert.deepEqual(Buffer.concat(chunks), fixtureAvatarPng);
      state.avatarAttempts++;
      if (state.avatarAttempts === 1) {
        sendJson(response, 503, { statusCode: "503", message: "Fixture upload unavailable" });
      } else {
        assert.equal(state.storedAvatarPath, null, "saved draft should reuse its uploaded photo on retry");
        state.storedAvatarPath = url.pathname.replace("/object/", "/object/public/");
        sendJson(response, 200, { Key: url.pathname.split("/object/")[1] });
      }
      return true;
    }
    if (method === "GET" && url.pathname.startsWith(publicAvatarPrefix)) {
      assert.equal(url.pathname, state.storedAvatarPath);
      response.writeHead(200, { "Content-Type": "image/png" });
      response.end(fixtureAvatarPng);
      return true;
    }
    switch (key) {
      case "POST /auth/v1/token": {
        assert.equal(url.searchParams.get("grant_type"), "password");
        const body = await readJson(request);
        if (commerceListingId && body.email === commerceBuyerEmail) {
          assert.equal(body.password, testerPassword);
          state.commerceBuyerSignIns++;
          // Fixture-only session; this token is never used with a real service.
          const signedInToken = [accessToken.split(".")[0], Buffer.from(
            JSON.stringify({sub: commerceBuyerId, role: "authenticated", exp: 4102444800}),
          ).toString("base64url"), "local-fixture-not-a-signature-buyer"].join(".");
          const auth = `Bearer ${signedInToken}`;
          buyerSessions.add(auth);
          issued.add(auth);
          sendJson(response, 200, {
            access_token: signedInToken, token_type: "bearer", refresh_token: "offline-buyer-fixture",
            expires_in: 3600, user: buyer,
          });
          return true;
        }
        if ((secondWorkshopCreator || setupAccountBoundary) && body.email === returnOtherCreatorEmail) {
          if (setupAccountBoundary) state.secondSetupSignIns = (state.secondSetupSignIns ?? 0) + 1;
          assert.equal(body.password, testerPassword);
          const token = [accessToken.split(".")[0], Buffer.from(
            JSON.stringify({ sub: sellerId, role: "authenticated", exp: 4102444800 }),
          ).toString("base64url"), "local-fixture-not-a-signature-second-creator"].join(".");
          const auth = `Bearer ${token}`;
          secondWorkshopSessions.add(auth);
          issued.add(auth);
          sendJson(response, 200, { access_token: token, token_type: "bearer", refresh_token: "offline-second-creator",
            expires_in: 3600, user: { ...user, id: sellerId, email: returnOtherCreatorEmail } });
          return true;
        }
        assert.equal(body.email, fixtureEmail);
        if (body.password === "offline-wrong-password") {
          state.invalidPasswords++;
          sendJson(response, 400, { error_code: "invalid_credentials", msg: "Invalid login credentials" });
          return true;
        }
        assert.equal(body.password, testerPassword);
        state.signIns++;
        const signedInToken = tokenForSignIn(state.signIns);
        issued.add(`Bearer ${signedInToken}`);
        sendJson(response, 200, {
          access_token: signedInToken,
          token_type: "bearer",
          refresh_token: "offline-fixture-refresh-token",
          expires_in: 3600,
          user: { ...fixtureUser, email: fixtureEmail },
        });
        return true;
      }
      case "POST /auth/v1/logout":
        expectSignedIn(request);
        if (state.accountDeleted) {
          assert.equal(url.searchParams.get("scope"), "local");
          state.localSignOuts++;
          if (state.localSignOuts === 1) {
            sendJson(response, 503, { error_code: "temporarily_unavailable", msg: "Try again." });
          } else {
            sendJson(response, 404, { error_code: "user_not_found", msg: "Account is gone." });
          }
          return true;
        }
        state.logoutAttempts++;
        if (state.failNextLogout) {
          state.failNextLogout = false;
          sendJson(response, 503, { error_code: "temporarily_unavailable", message: "Synthetic sign-out failure" });
        } else {
          response.writeHead(204).end();
        }
        return true;
      case "POST /functions/v1/delete-account": {
        assert.equal(request.headers.authorization, `Bearer ${tokenForSignIn(state.signIns)}`);
        assert.deepEqual(await readJson(request), { confirmation: "DELETE" });
        state.deletionAttempts++;
        assert.equal(state.signIns, 1 + state.deletionAttempts, "each deletion request needs fresh sign-in");
        if (state.deletionAttempts === 1) {
          sendJson(response, 503, { error: "fixture temporarily unavailable" });
          return true;
        }
        if (state.deletionAttempts === 2) {
          // An in-progress HTTP response must never be treated as completion.
          sendJson(response, 202, { deleted: true });
          return true;
        }
        state.accountDeleted = true;
        sendJson(response, 200, { deleted: true });
        return true;
      }
      case "GET /rest/v1/products": {
        state.catalogReads++;
        await state.beforeCatalogReply?.();
        if (state.denyGuestCatalog && !request.headers.authorization?.includes("local-fixture-not-a-signature")) {
          sendJson(response, 403, { code: "42501", message: "Synthetic guest read denied" });
          return true;
        }
        if (state.failCatalog) {
          sendJson(response, 503, { message: "Synthetic catalog outage" });
          return true;
        }
        if (state.emptyCatalog) {
          sendJson(response, 200, []);
          return true;
        }
        const products = [{
          id: productId,
          title: savedCollection ? "Café Trail Pack" : fixtureTitle,
          brand: sellerName,
          price: state.firstListingPrice ?? "29.00",
          url: state.firstListingUrl ?? new URL(storePath, url.origin).href,
          category: state.firstListingCategory ?? "Bags",
          image_url: privatePhoto?.ownerUrl ?? (guestOnboarding ? new URL("/fixture-onboarding.png", url.origin).href : null),
          user_id: state.firstListingWithoutSeller ? null : privatePhoto?.owner ?? sellerId,
          created_at: "2026-01-01T00:00:00.000Z",
          catalog_product_id: null,
          catalog_variant_id: null,
          product_moderation: null,
        }];
        products.push({ ...products[0], id: otherProductId, title: otherFixtureTitle,
          brand: "Fixture Supply", user_id: privatePhoto?.otherOwner ?? otherSellerId, image_url: privatePhoto?.otherUrl ?? (guestOnboarding ? new URL("/fixture-onboarding.png", url.origin).href : null) });
        if (historyPhotos) {
          for (const product of products) {
            product.image_url = new URL("/fixture-history-photo.png", url.origin).href;
            product.product_moderation = { status: "approved", is_blurred: false, is_hidden: false };
          }
        }
        if (discoveryRanking) {
          // Freshness favors this pack without viewer affinities; the
          // synthetic negative canonical signal reverses the order after login.
          products[0].created_at = new Date().toISOString();
          products[0].catalog_product_id = fixtureCanonical;
        }
        if (state.relatedPriceCoverage) {
          products[1].price = "$18.25";
          if (state.relatedThumbnailUri) products[1].image_url = state.relatedThumbnailUri;
          if (state.relatedPublicStory) {
            products[1].caption = state.relatedPublicStory;
            products[1].product_moderation = { status: "approved", is_blurred: false, is_hidden: false };
          }
          const repostUrl = new URL(products[1].url);
          repostUrl.searchParams.set("utm_source", "synthetic-repost");
          products.push({ ...products[1], id: "00000000-0000-4000-8000-000000000097", url: repostUrl.href });
          products.push({
            ...products[1],
            id: "00000000-0000-4000-8000-000000000096",
            title: "Fixture Related Without Price",
            price: null,
            image_url: state.relatedBrokenThumbnailUri ?? null,
            caption: state.previouslyFailedRelatedNowCovered ? "Withheld previously public story fixture." : null,
            ...(state.previouslyFailedRelatedNowCovered ? {
              product_moderation: { status: "approved", is_hidden: false, is_blurred: true },
            } : {}),
          });
          if (state.relatedProtectedThumbnailUri) products.push({
            ...products[1],
            id: "00000000-0000-4000-8000-000000000095",
            title: "Fixture Related With Private Photo",
            price: null,
            image_url: state.relatedProtectedThumbnailUri,
            caption: state.relatedProtectedStory ?? null,
          });
        }
        if (state.sellerPriceFixture) {
          products[0].price = "80.00";
          products.push(
            { ...products[0], id: "00000000-0000-4000-8000-000000000091", title: "Fixture Pocket Pack", price: "12.50" },
            { ...products[0], id: "00000000-0000-4000-8000-000000000092", title: "Fixture Unknown Price", price: null },
          );
          if (state.creatorPostsNoPrices) for (const post of products) post.price = null;
        }
        if (state.literalAllBrand) {
          products[1].brand = "All";
          products.push({
            ...products[1],
            id: "00000000-0000-4000-8000-000000000094",
            title: "Fixture Case Variant",
            brand: "ALL",
          });
        }
        if (brandEncoding) {
          for (const literal of literalBrandFixtures) {
            products.push({ ...products[0], ...literal, image_url: null });
          }
        }
        if (savedCollection) {
          products[1].title = "Fixture Reading Lamp";
          products[1].category = "Home";
          products.push({
            ...products[0],
            id: "00000000-0000-4000-8000-000000000082",
            title: "Unsaved Trail Pack",
            brand: "Fixture Unsaved",
          });
        }
        if (searchBrowse) {
          const extra = [
            ["00000000-0000-4000-8000-000000000061", "Fixture Pocket Phone", "smartphones"],
            ["00000000-0000-4000-8000-000000000062", "Fixture Lounge Carpet", "carpet"],
            ["00000000-0000-4000-8000-000000000063", "Fixture Unsorted Plate", null],
            ["00000000-0000-4000-8000-000000000064", "Fixture Blank Label", "   "],
            ["00000000-0000-4000-8000-000000000065", "Crème Brûlée Dish", "Serveware"],
          ];
          for (const [id, title, category] of extra) {
            products.push({ ...products[0], id, title, category, user_id: null });
          }
        }
        if (state.hiddenCatalog || state.hiddenByStatusCatalog) for (const product of products) {
          product.product_moderation = { is_hidden: state.hiddenCatalog, is_blurred: false, status: "hidden" };
        }
        if (state.retryPhotoEnabled) products[0].image_url = new URL("/fixture-image-retry.png", url.origin).href;
        if (state.moderationPhotoVersion > 0) {
          products[0].image_url = new URL(`/fixture-moderation-${state.moderationPhotoVersion}.png`, url.origin).href;
          products[0].product_moderation = { is_hidden: false, is_blurred: true, status: "blurred" };
        }
        if (savedOrder) {
          products[0].price = state.savedOrderWithoutPrices ? null : "30.00";
          products[1].price = state.savedOrderWithoutPrices ? null : "12.50";
          products[1].category = "Home";
        }
        if (state.fillOnboardingCatalog) {
          for (let n = 0; n < 26; n++) {
            products.push({ ...products[0], id: "00000000-0000-4000-8000-" + String(1000 + n).padStart(12, "0"),
              title: "New Setup Fixture " + n, category: "hoodies", created_at: "2026-02-01T00:00:00.000Z" });
          }
        }
        if (state.strictOnboardingProductMinimum && !state.singleListingOnboarding) {
          for (const extra of strictOnboardingExtras) products.push({ ...products[0], ...extra });
        }
        if (state.singleListingOnboarding || state.singleListingDiscovery) products.splice(1);
        if (Object.hasOwn(state, "firstListingBrand")) products[0].brand = state.firstListingBrand;
        if (commercePhotoPaths.length) {
          const ids = [productId, otherProductId, ...strictOnboardingExtras.map(({ id }) => id)];
          assert.equal(commercePhotoPaths.length, ids.length);
          for (const product of products) {
            const photo = commercePhotoPaths[ids.indexOf(product.id)];
            if (photo) {
              product.image_url = new URL(photo, url.origin).href;
              if (approvedSetupPhotos) product.product_moderation = { status: "approved", is_hidden: false, is_blurred: false };
              if (photoOnlySetup) Object.assign(product, { brand: null, price: null, url: null });
            }
          }
        }
        if (approvedSetupPhotos && state.strictOnboardingProductMinimum) {
          for (const product of products) {
            product.product_moderation ??= { status: "approved", is_hidden: false, is_blurred: false };
          }
          if (products[4] && state.withheldFifthSetupPhoto) {
            const pending = state.withheldFifthSetupPhoto === "pending";
            products[4] = { ...products[4], product_moderation: {
              status: pending ? "pending" : "approved", is_hidden: false, is_blurred: !pending,
            } };
          }
          if (state.withdrawSetupPhotoId) {
            const withdrawn = products.find((item) => item.id === state.withdrawSetupPhotoId);
            if (withdrawn) withdrawn.product_moderation = { status: "approved", is_hidden: false, is_blurred: true };
          }
          if (state.sparseSetupPhotos) products.splice(4);
        }
        if (state.collectionAdditions) products.push(...state.collectionAdditions);
        const sellerFilter = url.searchParams.get("user_id");
        sendJson(response, 200, sellerFilter
          ? products.filter((product) => sellerFilter === `eq.${product.user_id}`)
          : products);
        return true;
      }
      case "GET /rest/v1/rpc/search_sellers_by_name":
      case "GET /rest/v1/rpc/search_sellers_by_name_index_trial": {
        assert.ok(sellerAccent, "seller accent RPC should only run with explicit opt-in");
        assert.equal(url.pathname.endsWith("_index_trial"), sellerIndexTrial, "unexpected RPC variant");
        expectSignedIn(request);
        const query = url.searchParams.get("search_query");
        assert.ok(query && query.length >= 2 && query.length <= 80);
        state.accentReads.push(query);
        if (state.failAccentRead) {
          sendJson(response, 404, { code: "PGRST202", message: "Fixture accent RPC not installed" });
        } else {
          const sellers = [
            { ...cafeSeller, search: "cafe noel" },
            { ...cafeImports, search: "cafe imports" },
          ].filter((row) => row.search.includes(query)).map(({ search, ...row }) => row);
          sendJson(response, 200, sellers);
        }
        return true;
      }
      case "GET /rest/v1/user_profiles": {
        if (state.failEligibilityRead && url.searchParams.get("select") === "taste_onboarding_version") {
          sendJson(response, 503, { message: "Synthetic eligibility check outage" });
          return true;
        }
        if (state.failProfileRead && url.searchParams.get("user_id") === `eq.${userId}` &&
          url.searchParams.get("select") === "display_name,avatar_url,bio") {
          sendJson(response, 503, { code: "fixture_unavailable" });
          return true;
        }
        if (state.failSellerProfile && url.searchParams.get("user_id") === `eq.${sellerId}` &&
          url.searchParams.get("select") === "user_id,display_name,avatar_url,bio") {
          sendJson(response, 503, { code: "fixture_unavailable", message: "Internal seller fixture" });
          return true;
        }
        const profile = {
          user_id: userId,
          display_name: buyerRequest ? "Fixture Returning Buyer" : secondWorkshopRequest ? "Fixture Worktable Creator" : "Fixture Tester",
          avatar_url: buyerRequest ? null : state.profileAvatarUrl,
          bio: buyerRequest ? null : state.profileBio,
          taste_onboarding_version: guestOnboarding ? 1 : null,
        };
        const profiles = [
          profile,
          ...(secondWorkshopRequest ? [] : [{ ...profile, user_id: sellerId, display_name: sellerName, bio: null, avatar_url: null }]),
          { ...profile, user_id: otherSellerId, display_name: "Fixture Supply", bio: null, avatar_url: null },
        ];
        if (commerceSocialPilot && buyerRequest) {
          profiles.push({ ...profile, user_id: commerceCreatorId, display_name: "Fixture Workshop Creator", bio: null, avatar_url: null });
        }
        if (sellerAccent) profiles.push(cafeSeller, cafeImports);
        const search = url.searchParams.get("or");
        if (searchBrowse && search) {
          state.sellerSearchReads++;
          await state.beforeSellerSearchReply?.();
          if (state.failSellerSearch) {
            sendJson(response, 503, { message: "Synthetic seller search outage" });
            return true;
          }
          const query = /display_name\.ilike\.%([^%]*)%/.exec(search)?.[1];
          sendJson(response, 200, profiles.filter((row) => query && row.display_name.toLowerCase().includes(query)));
          return true;
        }
        const filter = url.searchParams.get("user_id") ?? "";
        const requestedIds = filter.startsWith("in.(") ? filter.slice(4, -1).split(",") : [];
        sendJson(response, 200, profiles.filter((row) =>
          filter === `eq.${row.user_id}` || requestedIds.includes(row.user_id)));
        return true;
      }
      case "GET /rest/v1/seller_blocks":
        expectSignedIn(request);
        assert.equal(url.searchParams.get("viewer_id"), `eq.${userId}`);
        state.blockReads++;
        if (state.failBlockReads) {
          sendJson(response, 400, { code: "fixture_read_error", message: "Try again." });
        } else {
          sendJson(response, 200, state.blocked ? [{ seller_id: sellerId }] : []);
        }
        return true;
      case "POST /rest/v1/seller_blocks":
        expectSignedIn(request);
        assert.deepEqual(await readJson(request), { viewer_id: userId, seller_id: sellerId });
        if (state.failNextBlockChange) {
          state.failNextBlockChange = false;
          sendJson(response, 403, { code: "42501", message: "Synthetic rejected change before any write" });
          return true;
        }
        state.blocked = true;
        state.blockWrites++;
        response.writeHead(201).end();
        return true;
      case "DELETE /rest/v1/seller_blocks":
        expectSignedIn(request);
        assert.equal(url.searchParams.get("viewer_id"), `eq.${userId}`);
        assert.equal(url.searchParams.get("seller_id"), `eq.${sellerId}`);
        if (state.failNextBlockChange) {
          state.failNextBlockChange = false;
          sendJson(response, 403, { code: "42501", message: "Synthetic rejected change before any write" });
          return true;
        }
        state.blocked = false;
        state.unblockWrites++;
        response.writeHead(204).end();
        return true;
      case "HEAD /rest/v1/user_follows": {
        const followsTarget = url.searchParams.get("following_id") === `eq.${sellerId}`;
        if ((state.failSellerCounts === "followers" && followsTarget) ||
          (state.failSellerCounts === true && (followsTarget || url.searchParams.get("follower_id") === `eq.${sellerId}`))) {
          response.writeHead(503).end();
          return true;
        }
        const followsFromViewer = url.searchParams.get("follower_id") === `eq.${userId}`;
        const count = state.followingSeller && (followsTarget || followsFromViewer) ? 1 : 0;
        response.writeHead(200, { "Content-Range": `*/${count}` }).end();
        return true;
      }
      case "GET /rest/v1/user_follows":
        expectSignedIn(request);
        if (url.searchParams.get("following_id") === `eq.${sellerId}`) {
          sendJson(response, 200, state.followingSeller ? [{ follower_id: userId }] : []);
        } else if (url.searchParams.get("follower_id") === `eq.${sellerId}`) {
          if (state.failSellerFollowingList) {
            sendJson(response, 503, { message: "Synthetic following-list outage" });
          } else {
            sendJson(response, 200, []);
          }
        } else {
          assert.equal(url.searchParams.get("follower_id"), `eq.${userId}`);
          state.followReads++;
          if (state.failFollowReads) {
            sendJson(response, 503, { code: "fixture_follow_unavailable", message: "Try again." });
            return true;
          }
          sendJson(response, 200, state.followingSeller ? [{ following_id: sellerId }] : []);
        }
        return true;
      case "POST /rest/v1/user_follows":
        expectSignedIn(request);
        assert.deepEqual(await readJson(request), { follower_id: userId, following_id: sellerId });
        assert.equal(state.followingSeller, false);
        state.followAttempts++;
        if (state.followAttempts === 1) {
          sendJson(response, 503, { code: "fixture_follow_unavailable", message: "Try again." });
          return true;
        }
        state.followingSeller = true;
        state.followWrites++;
        response.writeHead(201).end();
        return true;
      case "DELETE /rest/v1/user_follows":
        expectSignedIn(request);
        assert.equal(url.searchParams.get("follower_id"), `eq.${userId}`);
        assert.equal(url.searchParams.get("following_id"), `eq.${sellerId}`);
        assert.equal(state.followingSeller, true);
        state.followingSeller = false;
        state.unfollowWrites++;
        response.writeHead(204).end();
        return true;
      case "GET /rest/v1/product_saves":
        expectSignedIn(request);
        assert.equal(url.searchParams.get("user_id"), `eq.${userId}`);
        state.savedReads++;
        if (buyerRequest) {
          state.commerceBuyerSavedReads++;
          if (state.failBuyerSavedReads) {
            sendJson(response, 503, { message: "Synthetic returning viewer Saved interruption" });
            return true;
          }
          sendJson(response, 200, [
            ...(state.additionalBuyerSaved ? [{ product_id: additionalBuyerSaveId }] : []),
            ...(state.commerceBuyerSaved ? [{ product_id: commerceListingId }] : []),
          ]);
          return true;
        }
        if (state.failSavedReads) {
          sendJson(response, 503, { message: "Synthetic Saved read outage" });
          return true;
        }
        if (savedOrder) {
          assert.equal(url.searchParams.get("order"), "created_at.desc,product_id.asc");
          sendJson(response, 200, [{ product_id: otherProductId }, { product_id: productId }]);
          return true;
        }
        sendJson(response, 200, savedActions ? state.savedActionIds.map((id) => ({ product_id: id })) : savedCollection ? [{ product_id: productId }, { product_id: otherProductId }] : state.saved ? [{ product_id: productId }] : []);
        return true;
      case "POST /rest/v1/product_saves": {
        expectSignedIn(request);
        const body = await readJson(request);
        if (buyerRequest) {
          if (additionalBuyerSaveId && body.product_id === additionalBuyerSaveId) {
            assert.deepEqual(body, { user_id: commerceBuyerId, product_id: additionalBuyerSaveId });
            assert.equal(state.additionalBuyerSaved, false, "do not duplicate the new photo Save");
            state.additionalBuyerSaved = true;
            state.additionalBuyerSaveWrites++;
            response.writeHead(201).end();
            return true;
          }
          assert.deepEqual(body, { user_id: commerceBuyerId, product_id: commerceListingId });
          if (++state.commerceBuyerSaveAttempts === 1) {
            sendJson(response, 503, { code: "fixture_save_unavailable" });
            return true;
          }
          assert.equal(state.commerceBuyerSaved, false, "a retry must create only one Save");
          state.commerceBuyerSaved = true;
          if (state.commerceBuyerRemoves) {
            assert.equal(url.searchParams.get("on_conflict"), "user_id,product_id");
            assert.match(request.headers.prefer ?? "", /resolution=ignore-duplicates/);
            state.commerceBuyerUndos++;
          } else state.commerceBuyerSaves++;
          response.writeHead(201).end();
          return true;
        }
        assert.deepEqual(body, { user_id: userId, product_id: productId });
        if (state.failNextSave) {
          state.failNextSave = false;
          sendJson(response, 503, { code: "fixture_save_unavailable" });
          return true;
        }
        if (savedActions) {
          assert.equal(url.searchParams.get("on_conflict"), "user_id,product_id");
          assert.match(request.headers.prefer ?? "", /resolution=ignore-duplicates/);
          state.restores++;
          if (!state.savedActionIds.includes(productId)) state.savedActionIds.push(productId);
        } else {
          state.saveWrites++;
          state.saved = true;
        }
        response.writeHead(201).end();
        return true;
      }
      case "DELETE /rest/v1/product_saves": {
        expectSignedIn(request);
        if (buyerRequest) {
          assert.equal(url.searchParams.get("user_id"), `eq.${commerceBuyerId}`);
          if (additionalBuyerSaveId && url.searchParams.get("product_id") === `eq.${additionalBuyerSaveId}`) {
            assert.equal(url.searchParams.size, 2);
            assert.equal(state.additionalBuyerSaved, true);
            state.additionalBuyerSaved = false;
            state.additionalBuyerRemoveWrites++;
            response.writeHead(204).end();
            return true;
          }
          assert.equal(url.searchParams.get("product_id"), `eq.${commerceListingId}`);
          assert.equal(url.searchParams.size, 2);
          assert.equal(state.commerceBuyerSaved, true);
          if (++state.commerceBuyerRemoveAttempts === 1) {
            sendJson(response, 503, { code: "fixture_remove_unavailable" });
            return true;
          }
          state.commerceBuyerSaved = false;
          state.commerceBuyerRemoves++;
          response.writeHead(204).end();
          return true;
        }
        assert.ok(savedActions);
        assert.equal(url.searchParams.get("user_id"), `eq.${userId}`);
        assert.equal(url.searchParams.get("product_id"), `eq.${productId}`);
        assert.equal(url.searchParams.size, 2);
        if (++state.savedDeleteAttempts === 1) {
          sendJson(response, 503, { code: "fixture_unavailable" });
          return true;
        }
        state.savedActionIds = state.savedActionIds.filter((id) => id !== productId);
        state.savedDeletes++;
        response.writeHead(204).end();
        return true;
      }
      case "POST /rest/v1/product_reports": {
        expectSignedIn(request);
        const body = await readJson(request);
        assert.deepEqual(body, {
          product_id: communitySafetyPilot && buyerRequest ? commerceListingId : productId,
          reporter_id: userId,
          reason: "spam",
          details: fixtureReportDetails,
        });
        state.reportAttempts++;
        if (state.failNextReport) {
          state.failNextReport = false;
          sendJson(response, 503, { code: "fixture_unavailable" });
          return true;
        }
        if (state.reportWrites > 0) {
          sendJson(response, 409, { code: "23505" });
          return true;
        }
        state.reportWrites++;
        response.writeHead(201).end();
        return true;
      }
      case "POST /rest/v1/user_events": {
        expectSignedIn(request);
        const event = await readJson(request);
        if (event.event_type === "product_impression" &&
          ["for_you", "following"].includes(event.metadata?.source)) {
          assert.equal(event.user_id, userId);
          state.feedImpressions.push(event.product_id);
        } else if (event.event_type === "shop_click") {
          assert.equal(event.product_id, buyerRequest ? commerceListingId : productId);
          if (buyerRequest) {
            assert.equal(event.user_id, commerceBuyerId);
            state.commerceBuyerShopClicks++;
          } else state.shopClicks++;
        } else if (event.event_type === "product_dwell") {
          assert.equal(event.user_id, userId);
          assert.equal(event.metadata.source, "product_detail");
          assert.ok(event.metadata.duration_ms > 0);
          state.dwellEvents.push(event.product_id);
        } else if (event.event_type === "product_report") {
          assert.equal(event.product_id, communitySafetyPilot && buyerRequest ? commerceListingId : productId);
          assert.deepEqual(event.metadata, { reason: "spam" });
          state.reportEvents++;
        }
        response.writeHead(201).end();
        return true;
      }
      case "POST /rest/v1/user_profiles": {
        expectSignedIn(request);
        const payload = await readJson(request);
        if (url.searchParams.get("on_conflict") === "user_id" && Object.hasOwn(payload, "updated_at")) {
          const { updated_at, ...row } = payload;
          assert.ok(Number.isFinite(Date.parse(updated_at)));
          assert.deepEqual(row, {
            user_id: userId, display_name: "Fixture Tester", bio: "Updated fixture bio",
            avatar_url: url.origin + state.storedAvatarPath,
          });
          state.profileSaveAttempts++;
          if (state.profileSaveAttempts === 1) {
            sendJson(response, 503, { code: "fixture_unavailable" });
            return true;
          }
          state.profileBio = row.bio;
          state.profileAvatarUrl = row.avatar_url;
          state.profileWrites++;
        }
        response.writeHead(201).end();
        return true;
      }
      case "GET /rest/v1/user_taste_onboarding":
        expectSignedIn(request);
        if (setupAccountBoundary && secondWorkshopRequest) {
          assert.equal(url.searchParams.get("user_id"), `eq.${userId}`);
          sendJson(response, 200, state.secondSetupProgress ? [state.secondSetupProgress] : []);
          return true;
        }
        if (buyerRequest || secondWorkshopRequest) {
          sendJson(response, 200, [{ user_id: userId, version: 1, status: "completed" }]);
          return true;
        }
        if (state.failSetupStateRead) {
          const missing = state.setupStateErrorCode === "PGRST205";
          sendJson(response, missing ? 404 : 503, {
            code: missing ? "PGRST205" : "fixture_setup_unavailable",
            message: "Synthetic setup state internal detail",
          });
          return true;
        }
        sendJson(response, 200, state.onboardingProgress ? [state.onboardingProgress] : []);
        return true;
      case "POST /rest/v1/user_taste_onboarding": {
        expectSignedIn(request);
        assert.ok(guestOnboarding);
        const row = await readJson(request);
        assert.equal(row.user_id, userId);
        assert.equal(row.status, "in_progress");
        if (state.failNextOnboardingProgress) {
          state.failNextOnboardingProgress = false;
          state.onboardingProgressFailures++;
          sendJson(response, 503, { message: "Synthetic draft save failure" });
          return true;
        }
        if (setupAccountBoundary && secondWorkshopRequest) state.secondSetupProgress = row;
        else state.onboardingProgress = row;
        response.writeHead(201).end();
        return true;
      }
      case "POST /rest/v1/rpc/complete_taste_onboarding": {
        expectSignedIn(request);
        assert.ok(guestOnboarding);
        const args = await readJson(request);
        assert.equal(args.p_user_id, userId);
        assert.equal(args.p_categories.length, 3);
        const expectedPicks = state.singleListingOnboarding ? [productId] : [productId, otherProductId];
        if (state.strictOnboardingProductMinimum && !state.singleListingOnboarding) {
          expectedPicks.push(...strictOnboardingExtras.map(({ id }) => id));
        }
        assert.deepEqual(new Set(args.p_product_ids), new Set(expectedPicks));
        state.onboardingCompletionAttempts++;
        if (state.withdrawDuringSetupCompletion) {
          state.withdrawDuringSetupCompletion = false;
          state.withheldFifthSetupPhoto = "covered";
          sendJson(response, 400, { message: "complete_taste_onboarding: at least 5 products are required" });
          return true;
        }
        // Match the checked-in completion migration for this contract test.
        if (state.strictOnboardingProductMinimum && new Set(args.p_product_ids).size < 5) {
          sendJson(response, 400, { message: "complete_taste_onboarding: at least 5 products are required" });
          return true;
        }
        if (state.failOnboardingCompletion) {
          state.failOnboardingCompletion = false;
          sendJson(response, 503, { message: "Synthetic onboarding failure" });
          return true;
        }
        assert.equal(state.onboardingCompletions++, 0);
        if (setupAccountBoundary && secondWorkshopRequest) {
          state.secondSetupProgress = { ...state.secondSetupProgress, status: "completed" };
        } else {
          state.onboardingProgress = { ...state.onboardingProgress, status: "completed" };
        }
        sendJson(response, 200, { completed: true });
        return true;
      }
      case "GET /fixture-image-retry.png":
        if (++state.retryPhotoReads <= state.retryPhotoFailures) {
          response.writeHead(503, { "Cache-Control": "no-store" });
          response.end();
        } else {
          response.writeHead(200, { "Content-Type": "image/png", "Cache-Control": "no-store" });
          response.end(fixtureAvatarPng);
        }
        return true;
      case "GET /fixture-moderation-1.png":
      case "GET /fixture-moderation-2.png":
      case "GET /fixture-moderation-3.png":
        state.moderationPhotoReads.push(url.pathname);
        response.writeHead(200, { "Content-Type": "image/png", "Cache-Control": "no-store" });
        response.end(fixtureAvatarPng);
        return true;
      case "GET /fixture-history-photo.png":
        assert.ok(historyPhotos);
        response.writeHead(200, { "Content-Type": "image/png" });
        response.end(fixtureAvatarPng);
        return true;
      case "GET /fixture-onboarding.png":
        assert.ok(guestOnboarding);
        response.writeHead(200, { "Content-Type": "image/png" });
        response.end(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aPs0AAAAASUVORK5CYII=", "base64"));
        return true;
      case "GET /rest/v1/product_likes":
        expectSignedIn(request);
        state.likeReads++;
        assert.equal(url.searchParams.get("user_id"), `eq.${userId}`);
        if (state.failLikesReads) {
          sendJson(response, 503, { message: "Synthetic Likes read outage" });
          return true;
        }
        sendJson(response, 200, state.liked ? [{ product_id: productId }] : []);
        return true;
      case "POST /rest/v1/product_likes": {
        expectSignedIn(request);
        assert.deepEqual(await readJson(request), { user_id: userId, product_id: productId });
        if (++state.likeAttempts === 1) {
          sendJson(response, 503, { code: "fixture_like_unavailable" });
          return true;
        }
        state.likeWrites++;
        state.liked = true;
        response.writeHead(201).end();
        return true;
      }
      case "GET /rest/v1/user_taste_affinities":
        expectSignedIn(request);
        if (discoveryRanking) assert.equal(url.searchParams.get("user_id"), `eq.${userId}`);
        sendJson(response, 200, discoveryRanking ? [{
          taste_entity_id: tasteEntityId,
          recent_score: -12,
          long_term_score: -12,
          positive_signal_count: 0,
          negative_signal_count: 3,
          last_interaction_at: "2026-01-01T00:00:00.000Z",
          updated_at: "2026-01-01T00:00:00.000Z",
        }] : []);
        return true;
      case "GET /rest/v1/catalog_products":
        if (!discoveryRanking) return false;
        assert.equal(url.searchParams.get("id"), `in.(${fixtureCanonical})`);
        sendJson(response, 200, [{ id: fixtureCanonical, name: fixtureTitle, model_number: null }]);
        return true;
      case "GET /rest/v1/catalog_aliases":
        if (!discoveryRanking) return false;
        assert.equal(url.searchParams.get("entity_type"), "eq.product");
        assert.equal(url.searchParams.get("entity_id"), `in.(${fixtureCanonical})`);
        sendJson(response, 200, []);
        return true;
      case "GET /rest/v1/taste_entities":
        assert.ok(discoveryRanking, "only the discovery fixture has taste entities");
        expectSignedIn(request);
        assert.equal(url.searchParams.get("id"), `in.(${tasteEntityId})`);
        sendJson(response, 200, [{
          id: tasteEntityId, entity_type: "canonical_product", entity_key: fixtureCanonical, display_name: null,
        }]);
        return true;
      case "GET /fixture-store/item":
        assert.equal(url.pathname + url.search, storePath);
        response.writeHead(200, { "Content-Type": "text/html" });
        response.end("<!doctype html><title>Fixture Store</title><h1>Fixture Store</h1>");
        return true;
      default:
        return false;
    }
  }
  return { state, handle };
}
