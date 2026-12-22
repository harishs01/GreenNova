import React from "react";
import { beforeEach, afterEach, describe, it, expect, vi } from "vitest";
import { render, screen, within, waitFor, cleanup } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import "@testing-library/jest-dom/vitest";
import { MemoryRouter } from "react-router-dom";

const mocks = vi.hoisted(() => ({
  api: vi.fn(),
  auth: {
    currentUser: { uid: "grower-1", getIdToken: async () => "fake-token" },
    onAuthStateChanged: vi.fn(),
  },
  garden: vi.fn(),
  finance: vi.fn(),
}));

vi.mock("../services/api", () => ({ default: { request: mocks.api } }));
vi.mock("../config/firebase", () => ({ auth: mocks.auth }));
vi.mock("../services/gardenService", () => ({ getGardenPlants: mocks.garden }));
vi.mock("../services/communityFinanceService", () => ({ getCommunityFinance: mocks.finance }));

// Keep this import pointed to the actual existing seller dashboard.
import SellerDashboard from "../pages/seller/SellerDashboard";

let state;
const makeState = () => ({
  individualAvailable: 10000,
  communityAvailable: 10000,
  manager: true,
  fulfilled: true,
  listings: [],
  timeoutAfterCommit: false,
  rejectPublish: false,
});

const reply = (data) => ({ data: JSON.parse(JSON.stringify(data)) });
const fail = (status, detail) => Object.assign(new Error(detail), { response: { status, data: { detail } } });
const listingPosts = () => mocks.api.mock.calls.map(([config]) => config)
  .filter(c => c.method === "POST" && /listings$/.test(c.url));

function mockedServer({ method, url, data }) {
  if (method === "GET" && url === "/seller/inventory") {
    const reserved = 10000 - state.individualAvailable;
    return reply({ total_batches: 1, total_available_g: state.individualAvailable,
      total_reserved_g: reserved, total_sold_g: 0, inventory: [{
        inventory_id: "inventory-1", plant_id: "plant-1", crop_name: "Tomato",
        status: "available", garden_name: "Terrace Garden", owner_type: "individual",
        total_quantity_g: 10000, available_quantity_g: state.individualAvailable,
        reserved_quantity_g: reserved, listed_quantity_g: reserved,
        sold_quantity_g: 0, damaged_quantity_g: 0,
      }] });
  }
  if (method === "GET" && url === "/seller/communities") return reply({
    communities: [{ community_id: "community-1", name: "Test Community" }],
  });
  if (method === "GET" && url.endsWith("/inventory") && url.includes("/communities/")) {
    return reply({
      community_id: "community-1", community_name: "Test Community",
      total_available_g: state.communityAvailable, total_delivered_g: 10000,
      total_reserved_g: 10000 - state.communityAvailable, total_sold_g: 0,
      inventory: [{
        project_id: "project-1", project_name: "Collective Brinjal",
        crop_name: "brinjal", project_status: state.fulfilled ? "fulfilled" : "cultivating",
        available_g: state.communityAvailable, target_g: 10000, delivered_g: 10000,
        reserved_g: 10000 - state.communityAvailable, sold_g: 0,
        expected_price_paise: 6000, can_manage_sales: state.manager,
        can_publish_listing: state.manager && state.fulfilled && state.communityAvailable > 0,
      }],
    });
  }
  if (method === "GET" && url.endsWith("/contributions")) return reply({
    contributions: [], total_harvested_g: 0,
  });
  if (method === "GET" && url === "/seller/listings") return reply({ listings: state.listings });
  if (method === "POST" && ["/seller/listings", "/seller/community-listings"].includes(url)) {
    const type = url.includes("community") ? "community" : "individual";
    const previous = state.listings.find(x => x.request_id === data.request_id);
    if (previous) return reply(previous);
    if (state.rejectPublish) throw fail(409, "Insufficient available stock");
    if (type === "community" && (!state.manager || !state.fulfilled)) throw fail(403, "Access denied");
    const key = type === "community" ? "communityAvailable" : "individualAvailable";
    if (data.quantity_g > state[key]) throw fail(409, "Insufficient available stock");
    state[key] -= data.quantity_g;
    const listing = {
      ...data, listing_id: "listing-" + (state.listings.length + 1),
      owner_type: type, status: "active", remaining_quantity_g: data.quantity_g,
      crop_name: type === "community" ? "brinjal" : "Tomato",
      project_name: "Collective Brinjal",
    };
    state.listings.push(listing);
    if (state.timeoutAfterCommit) {
      state.timeoutAfterCommit = false;
      throw new Error("Connection lost after commit");
    }
    return reply(listing);
  }
  if (method === "PATCH" && /\/listings\/|\/community-listings\//.test(url)) {
    const listing = state.listings.find(x => x.listing_id === url.split("/").pop());
    if (!listing) throw fail(404, "Listing not found");
    if (listing.status === "cancelled" && data.status !== "cancelled") throw fail(409, "Cancelled");
    if (data.status === "cancelled" && listing.status !== "cancelled") {
      const key = listing.owner_type === "community" ? "communityAvailable" : "individualAvailable";
      state[key] += listing.remaining_quantity_g;
      listing.remaining_quantity_g = 0;
    }
    listing.status = data.status;
    return reply(listing);
  }
  throw new Error(`Unexpected test API request: ${method} ${url}`);
}

beforeEach(() => {
  sessionStorage.clear();
  state = makeState();
  mocks.auth.currentUser = { uid: "grower-1", getIdToken: async () => "fake-token" };
  mocks.auth.onAuthStateChanged.mockImplementation(cb => {
    cb(mocks.auth.currentUser); return () => {};
  });
  mocks.garden.mockResolvedValue({ harvested_plants: [] });
  mocks.finance.mockResolvedValue({ accessible_projects: 1, my_finance: { total_revenue: 0 } });
  mocks.api.mockReset().mockImplementation(async config => mockedServer(config));
  // jsdom may not implement native modal methods.
  Object.defineProperty(HTMLDialogElement.prototype, "showModal", {
    configurable: true, value() { this.setAttribute("open", ""); },
  });
  Object.defineProperty(HTMLDialogElement.prototype, "close", {
    configurable: true, value() { this.removeAttribute("open"); },
  });
  if (!globalThis.crypto?.randomUUID) vi.stubGlobal("crypto", { randomUUID: () => "test-request-" + Math.random().toString(36).slice(2) });
  vi.spyOn(window, "confirm").mockReturnValue(true);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const mount = () => render(<MemoryRouter><SellerDashboard/></MemoryRouter>);
async function openIndividual(user) {
  await user.click(await screen.findByRole("button", { name: "Sell Now" }));
  return within(await screen.findByRole("dialog"));
}
async function openCommunity(user) {
  await user.click(screen.getByRole("button", { name: "Community", exact: true }));
  return screen.findByRole("button", { name: "Sell Now" });
}
async function fill(user, modal, quantity = "4", price = "60") {
  await user.clear(modal.getByLabelText("Quantity to list (kg)"));
  await user.type(modal.getByLabelText("Quantity to list (kg)"), quantity);
  await user.clear(modal.getByLabelText("Price per kg (₹)"));
  await user.type(modal.getByLabelText("Price per kg (₹)"), price);
}
async function statusButton(user, name) {
  await user.click(await screen.findByRole("button", { name, exact: true }));
}

describe("Seller dashboard marketplace workflow (mocked API)", () => {
  it("publishes individual stock, pauses, resumes, cancels and refreshes inventory", async () => {
    const user = userEvent.setup(); mount();
    const modal = await openIndividual(user);
    await fill(user, modal);
    await user.click(modal.getByRole("button", { name: "Publish Listing" }));
    await screen.findByRole("button", { name: "Pause" });
    expect(state.individualAvailable).toBe(6000);
    expect(listingPosts()[0].data).toEqual(expect.objectContaining({
      inventory_id: "inventory-1", quantity_g: 4000, price_per_kg_paise: 6000,
    }));
    await statusButton(user, "Pause");
    await screen.findByRole("button", { name: "Resume" });
    expect(state.individualAvailable).toBe(6000);
    await statusButton(user, "Resume");
    await screen.findByRole("button", { name: "Pause" });
    await statusButton(user, "Cancel");
    await waitFor(() => expect(screen.getByText("cancelled", { selector: ".ss-listing-status" })).toBeInTheDocument());
    expect(state.individualAvailable).toBe(10000);
    await user.click(screen.getByRole("button", { name: "Browse Inventory" }));
    await screen.findByRole("button", { name: "Sell Now" });
    expect(screen.getByText("10 kg", { selector: ".ss-stock-value" })).toBeInTheDocument();
  });

  it("publishes and cancels a fulfilled community listing", async () => {
    const user = userEvent.setup(); mount();
    await user.click(await openCommunity(user));
    const modal = within(await screen.findByRole("dialog"));
    await fill(user, modal, "2.5", "80");
    await user.click(modal.getByRole("button", { name: "Publish Listing" }));
    await screen.findByRole("button", { name: "Pause" });
    expect(state.communityAvailable).toBe(7500);
    expect(listingPosts()[0]).toMatchObject({
      url: "/seller/community-listings",
      data: { community_id: "community-1", project_id: "project-1",
        crop_name: "brinjal", quantity_g: 2500, price_per_kg_paise: 8000 },
    });
    await statusButton(user, "Pause");
    await screen.findByRole("button", { name: "Resume" });
    await statusButton(user, "Resume");
    await screen.findByRole("button", { name: "Pause" });
    await statusButton(user, "Cancel");
    await waitFor(() => expect(screen.getByText("cancelled", { selector: ".ss-listing-status" })).toBeInTheDocument());
    expect(state.communityAvailable).toBe(10000);
    expect(state.individualAvailable).toBe(10000);
  });

  it("does not show community Sell Now to a read-only member", async () => {
    state.manager = false;
    const user = userEvent.setup(); mount();
    await user.click(screen.getByRole("button", { name: "Community", exact: true }));
    await screen.findByText("View only");
    expect(screen.queryByRole("button", { name: "Sell Now" })).not.toBeInTheDocument();
  });

  it("disables community publishing before project fulfilment", async () => {
    state.fulfilled = false;
    const user = userEvent.setup(); mount();
    expect(await openCommunity(user)).toBeDisabled();
    expect(screen.getByText("Complete collective delivery before publishing.")).toBeInTheDocument();
  });

  it.each([["0","60"], ["-1","60"], ["10.001","60"], ["2.0001","60"], ["2","0"], ["2","1.001"]])(
    "blocks invalid listing input (%s kg, %s price)", async (quantity, price) => {
      const user = userEvent.setup(); mount();
      const modal = await openIndividual(user);
      await fill(user, modal, quantity, price);
      expect(modal.getByRole("button", { name: "Publish Listing" })).toBeDisabled();
      expect(listingPosts()).toHaveLength(0);
    });

  it("disables publishing while the first request is in flight", async () => {
    const user = userEvent.setup(); mount();
    const modal = await openIndividual(user);
    await fill(user, modal, "1", "60");
    let release;
    const normal = mocks.api.getMockImplementation();
    mocks.api.mockImplementation(config => {
      if (config.method === "POST") return new Promise(resolve => {
        release = () => resolve(mockedServer(config));
      });
      return normal(config);
    });
    await user.click(modal.getByRole("button", { name: "Publish Listing" }));
    expect(await modal.findByRole("button", { name: "Publishing..." })).toBeDisabled();
    expect(listingPosts()).toHaveLength(1);
    release();
    await screen.findByRole("button", { name: "Pause" });
    expect(state.individualAvailable).toBe(9000);
  });

  it("retries timeout after commit with the same request ID after a remount", async () => {
    const user = userEvent.setup();
    state.timeoutAfterCommit = true;
    const view = mount();
    const modal = await openIndividual(user);
    await fill(user, modal, "2", "60");
    await user.click(modal.getByRole("button", { name: "Publish Listing" }));
    await modal.findByText(/result not confirmed/);
    expect(state.listings).toHaveLength(1);
    const originalId = listingPosts()[0].data.request_id;
    view.unmount();
    mount();
    await user.click(await screen.findByRole("button", { name: "Resume saved listing" }));
    const retryModal = within(await screen.findByRole("dialog"));
    expect(retryModal.getByLabelText("Quantity to list (kg)")).toBeDisabled();
    await user.click(retryModal.getByRole("button", { name: "Retry Saved Request" }));
    await screen.findByRole("button", { name: "Pause" });
    expect(listingPosts()).toHaveLength(2);
    expect(listingPosts()[1].data.request_id).toBe(originalId);
    expect(state.listings).toHaveLength(1);
    expect(state.individualAvailable).toBe(8000);
  });

  it("shows a definitive API stock conflict without creating a listing", async () => {
    state.rejectPublish = true;
    const user = userEvent.setup(); mount();
    const modal = await openIndividual(user);
    await fill(user, modal);
    await user.click(modal.getByRole("button", { name: "Publish Listing" }));
    expect(await modal.findByRole("alert")).toHaveTextContent("Insufficient available stock");
    expect(state.individualAvailable).toBe(10000);
    expect(state.listings).toHaveLength(0);
    expect(modal.getByRole("button", { name: "Publish Listing" })).toBeEnabled();
  });

  it("reloads an existing listing from the API on mount", async () => {
    mockedServer({ method: "POST", url: "/seller/listings", data: {
      inventory_id: "inventory-1", request_id: "existing-001", quantity_g: 2000,
      price_per_kg_paise: 6000, description: "Existing listing",
    } });
    const user = userEvent.setup(); mount();
    await user.click(screen.getByRole("button", { name: "Marketplace Listings" }));
    expect(await screen.findByText("Existing listing")).toBeInTheDocument();
    expect(listingPosts()).toHaveLength(0);
  });

  it("keeps existing harvest and community finance navigation available", async () => {
    const user = userEvent.setup(); mount();
    await user.click(screen.getByRole("button", { name: "My Harvests" }));
    await screen.findByText("No personal harvests yet");
    await openCommunity(user);
    await user.click(screen.getByRole("button", { name: "Revenue & Settlements" }));
    expect(await screen.findByRole("button", { name: "Open Community Finance Workspace" })).toBeInTheDocument();
    expect(mocks.finance).toHaveBeenCalledWith("community-1");
  });
});
