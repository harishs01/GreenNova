import { describe, it, expect, vi, beforeEach } from "vitest";

const mocks = vi.hoisted(() => ({
  api: vi.fn(),
  auth: { currentUser: null },
}));

vi.mock("../services/api", () => ({ default: { request: mocks.api } }));
vi.mock("../config/firebase", () => ({ auth: mocks.auth }));

import {
  toMinorUnits, potentialValue, createListing, updateListingStatus,
  getSellerListings, getMarketplaceListings,
  readPendingListing, savePendingListing, clearPendingListing,
} from "../services/marketplaceService";

beforeEach(() => {
  sessionStorage.clear();
  mocks.auth.currentUser = { uid: "grower-1", getIdToken: vi.fn().mockResolvedValue("token") };
  mocks.api.mockReset().mockResolvedValue({ data: { status: "active", listings: [] } });
});

describe("Marketplace decimal validation", () => {
  it.each([["2.5", 2500], ["0.001", 1], ["12", 12000], ["100000", 100000000]])(
    "converts %s kg accurately", (value, grams) => {
      expect(toMinorUnits(value, 3, 100000000)).toBe(grams);
    });
  it.each(["0", "-1", "1.0001", "abc", "1e2", "100001", "", "1."])
    ("rejects invalid quantity %s", value => {
      expect(toMinorUnits(value, 3, 100000000)).toBeNull();
    });
  it("validates paise and calculates estimated value", () => {
    expect(toMinorUnits("60.25", 2, 10000000)).toBe(6025);
    expect(toMinorUnits("1.001", 2, 10000000)).toBeNull();
    expect(toMinorUnits("0", 2, 10000000)).toBeNull();
    expect(potentialValue(2500, 6000)).toBe(15000);
  });
});

describe("Marketplace API contract", () => {
  it.each([["individual", "/seller/listings"], ["community", "/seller/community-listings"]])(
    "routes %s create and status requests", async (type, path) => {
      const payload = { request_id: "fixed-request-001", quantity_g: 2000, price_per_kg_paise: 6000 };
      await createListing("grower-1", type, payload);
      expect(mocks.api).toHaveBeenLastCalledWith(expect.objectContaining({
        method: "POST", url: path, data: payload, headers: { Authorization: "Bearer token" },
      }));
      await updateListingStatus("grower-1", { owner_type: type, listing_id: "listing-1" }, "paused");
      expect(mocks.api).toHaveBeenLastCalledWith(expect.objectContaining({
        method: "PATCH", url: path + "/listing-1", data: { status: "paused" },
      }));
    });
  it("loads seller and consumer catalogs", async () => {
    await getSellerListings("grower-1");
    expect(mocks.api).toHaveBeenLastCalledWith(expect.objectContaining({ method: "GET", url: "/seller/listings" }));
    await getMarketplaceListings("grower-1");
    expect(mocks.api).toHaveBeenLastCalledWith(expect.objectContaining({ method: "GET", url: "/marketplace/listings" }));
  });
  it("rejects an incorrect user before sending a request", async () => {
    await expect(getSellerListings("other-uid")).rejects.toThrow("User session changed");
    expect(mocks.api).not.toHaveBeenCalled();
  });
  it("rejects a session change during token retrieval", async () => {
    mocks.auth.currentUser.getIdToken.mockImplementation(async () => {
      mocks.auth.currentUser = { uid: "other-uid" };
      return "stale-token";
    });
    await expect(getSellerListings("grower-1")).rejects.toThrow("User session changed");
    expect(mocks.api).not.toHaveBeenCalled();
  });
  it("rejects a session change during response handling", async () => {
    mocks.api.mockImplementationOnce(async () => {
      mocks.auth.currentUser = null;
      return { data: { listings: [] } };
    });
    await expect(getSellerListings("grower-1")).rejects.toThrow("User session changed");
  });
  it("isolates saved publish requests by account and preserves the exact payload", () => {
    const saved = { source: { type: "individual" }, payload: { request_id: "same-id", quantity_g: 2000 } };
    savePendingListing("grower-1", saved);
    expect(readPendingListing("grower-1")).toEqual({ ...saved, uid: "grower-1" });
    expect(readPendingListing("grower-2")).toBeNull();
    clearPendingListing("grower-1");
    expect(readPendingListing("grower-1")).toBeNull();
  });
});
