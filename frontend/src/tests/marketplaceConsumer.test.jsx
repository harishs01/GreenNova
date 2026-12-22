import React from "react";
import { beforeEach, afterEach, describe, it, expect, vi } from "vitest";
import { render, screen, within, waitFor, cleanup } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import "@testing-library/jest-dom/vitest";
import { MemoryRouter } from "react-router-dom";

const mocks = vi.hoisted(() => ({
  api: vi.fn(),
  auth: {
    currentUser: { uid: "consumer-1", getIdToken: async () => "fake-token" },
    onAuthStateChanged: vi.fn(),
    signOut: vi.fn(),
  },
}));
vi.mock("../services/api", () => ({ default: { request: mocks.api } }));
vi.mock("../config/firebase", () => ({ auth: mocks.auth }));

import ConsumerDashboard from "../pages/dashboard/ConsumerDashboard";
import { validListings, cartDetails, setCartQuantity, readCart, persistCart } from "../services/consumerCart";

const tomato = {
  listing_id:"tomato-1", crop_name:"Tomato", owner_type:"individual", status:"active",
  category:"Vegetable", remaining_quantity_g:3000, price_per_kg_paise:6000, description:"Homegrown tomatoes.",
};
const brinjal = {
  listing_id:"brinjal-1", crop_name:"Brinjal", owner_type:"community", status:"active",
  community_name:"Green Community", remaining_quantity_g:5000, price_per_kg_paise:4500,
};
let catalog;
beforeEach(() => {
  localStorage.clear();
  catalog = [tomato, brinjal];
  mocks.auth.currentUser = { uid: "consumer-1", getIdToken: async () => "fake-token" };
  mocks.auth.onAuthStateChanged.mockImplementation(cb => { cb(mocks.auth.currentUser); return () => {}; });
  mocks.api.mockReset().mockImplementation(async config => {
    if (config.method !== "GET" || config.url !== "/marketplace/listings") throw new Error("Unexpected request");
    return { data: { listings: catalog } };
  });
  Object.defineProperty(HTMLDialogElement.prototype, "showModal", { configurable:true, value(){this.setAttribute("open","");} });
  Object.defineProperty(HTMLDialogElement.prototype, "close", { configurable:true, value(){this.removeAttribute("open");} });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });
function mount() { return render(<MemoryRouter><ConsumerDashboard/></MemoryRouter>); }
async function addTomato(user) { await user.click(await screen.findByRole("button",{name:"Add Tomato to cart"})); }
async function openCart(user) { await user.click(screen.getByRole("button",{name:/^Cart/})); }

describe("Consumer cart helpers", () => {
  it("accepts only active valid unique listings", () => {
    expect(validListings([tomato,tomato,{...brinjal,status:"paused"},{...brinjal,listing_id:"empty",remaining_quantity_g:0}])).toEqual([tomato]);
  });
  it("validates stock and calculates subtotal using paise", () => {
    const cart = setCartQuantity([], tomato, 2500);
    expect(cartDetails(cart,[tomato]).subtotalPaise).toBe(15000);
    expect(setCartQuantity(cart,tomato,4000)).toEqual(cart);
    expect(cartDetails(cart,[{...tomato,remaining_quantity_g:1000}]).invalidCount).toBe(1);
    expect(cartDetails(cart,[]).subtotalPaise).toBe(0);
  });
  it("persists cart IDs and quantities per account", () => {
    const cart = [{listingId:"tomato-1",quantityG:1000}];
    expect(persistCart("consumer-1",cart)).toBe(true);
    expect(readCart("consumer-1")).toEqual(cart);
    expect(readCart("consumer-2")).toEqual([]);
  });
});

describe("Consumer marketplace UI (mocked API)", () => {
  it("loads real catalog fields through authenticated marketplace GET and filters sources", async () => {
    const user=userEvent.setup(); mount();
    await screen.findByRole("button",{name:"Add Tomato to cart"});
    expect(mocks.api).toHaveBeenCalledWith(expect.objectContaining({
      method:"GET",url:"/marketplace/listings",headers:{Authorization:"Bearer fake-token"},
    }));
    await user.click(screen.getByRole("button",{name:"Community farms"}));
    expect(screen.getByRole("button",{name:"Add Brinjal to cart"})).toBeInTheDocument();
    expect(screen.queryByRole("button",{name:"Add Tomato to cart"})).not.toBeInTheDocument();
    await user.click(screen.getByRole("button",{name:"All produce"}));
    await user.type(screen.getByRole("searchbox",{name:"Search produce"}),"tomato");
    expect(screen.getByRole("button",{name:"Add Tomato to cart"})).toBeInTheDocument();
    expect(screen.queryByRole("button",{name:"Add Brinjal to cart"})).not.toBeInTheDocument();
  });
  it("sorts by price", async () => {
    const user=userEvent.setup(); mount();
    await screen.findByRole("button",{name:"Add Tomato to cart"});
    await user.selectOptions(screen.getByRole("combobox",{name:"Sort products"}),"price-low");
    const cards=within(screen.getByRole("region",{name:"Available products"})).getAllByRole("heading",{level:3});
    expect(cards.map(x=>x.textContent)).toEqual(["Brinjal","Tomato"]);
  });
  it("adds, increases and removes cart items without submitting an order", async () => {
    const user=userEvent.setup(); mount();
    await addTomato(user);
    await openCart(user);
    expect(screen.getByRole("button",{name:"Checkout not available yet"})).toBeDisabled();
    await user.click(screen.getByRole("button",{name:"Increase Tomato quantity"}));
    expect(screen.getByText("1.25 kg in cart")).toBeInTheDocument();
    await user.click(screen.getByRole("button",{name:"Remove Tomato"}));
    expect(screen.getByText("Your cart is empty")).toBeInTheDocument();
    expect(mocks.api.mock.calls.every(([config])=>config.method==="GET")).toBe(true);
  });
  it("prevents adding more than currently listed quantity", async () => {
    const user=userEvent.setup(); mount();
    await addTomato(user); await addTomato(user); await addTomato(user);
    expect(screen.getByRole("button",{name:"Add Tomato to cart"})).toBeDisabled();
    await openCart(user);
    expect(screen.getByText("3 kg in cart")).toBeInTheDocument();
    expect(screen.getByRole("button",{name:"Increase Tomato quantity"})).toBeDisabled();
  });
  it("supports validated custom quantity in product details", async () => {
    const user=userEvent.setup(); mount();
    await user.click(await screen.findByRole("button",{name:"View Tomato details"}));
    const modal=within(await screen.findByRole("dialog"));
    const quantity=modal.getByLabelText("Quantity (kg)");
    await user.clear(quantity); await user.type(quantity,"4");
    expect(modal.getByRole("button",{name:"Add to Cart"})).toBeDisabled();
    await user.clear(quantity); await user.type(quantity,"0.5");
    await user.click(modal.getByRole("button",{name:"Add to Cart"}));
    await openCart(user);
    expect(screen.getByText("0.5 kg in cart")).toBeInTheDocument();
  });
  it("preserves account cart after dashboard remount", async () => {
    const user=userEvent.setup();const view=mount();
    await addTomato(user);
    await waitFor(()=>expect(readCart("consumer-1")).toHaveLength(1));
    view.unmount(); mount();
    await screen.findByRole("button",{name:"Add Tomato to cart"});
    await openCart(user);
    expect(screen.getByText("1 kg in cart")).toBeInTheDocument();
  });
  it("flags a listing that becomes unavailable after refresh", async () => {
    const user=userEvent.setup(); mount();
    await addTomato(user); await openCart(user);
    catalog=[brinjal];
    await user.click(screen.getByRole("button",{name:"Refresh"}));
    expect(await screen.findByText("Listing no longer available.")).toBeInTheDocument();
    expect(screen.getByRole("button",{name:"Checkout not available yet"})).toBeDisabled();
  });
  it("displays API error and retries successfully", async () => {
    mocks.api.mockRejectedValueOnce(new Error("Network error"));
    const user=userEvent.setup(); mount();
    expect(await screen.findByRole("alert")).toHaveTextContent("Network error");
    await user.click(screen.getByRole("button",{name:"Retry"}));
    expect(await screen.findByRole("button",{name:"Add Tomato to cart"})).toBeInTheDocument();
  });
});
