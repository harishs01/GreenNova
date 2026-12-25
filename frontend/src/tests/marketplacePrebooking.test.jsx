import React from "react";
import { beforeEach, afterEach, it, expect, vi } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";

const mock = vi.hoisted(() => ({
  discoverGrowers: vi.fn(), createProduceRequest: vi.fn(), myProduceRequests: vi.fn(),
  cancelProduceRequest: vi.fn(), myBookings: vi.fn(), cancelBooking: vi.fn(),
  getRequestSettings: vi.fn(), saveRequestSettings: vi.fn(),
  incomingProduceRequests: vi.fn(), actOnProduceRequest: vi.fn(),
  sellerOffers: vi.fn(), incomingBookings: vi.fn(), updateOffer: vi.fn(), sellerBookingAction: vi.fn(),
}));
const inventory = vi.hoisted(() => vi.fn());
vi.mock("../services/prebookingService", () => mock);
vi.mock("../services/sellerService", () => ({getSellerInventory: inventory, sellerError: e => e.message}));
vi.mock("../config/firebase", () => ({auth:{currentUser:{uid:"consumer"}}}));
vi.mock("../services/api", () => ({default:{request:vi.fn()}}));
vi.mock("../components/Orders", () => ({Checkout:({details}) => <div>Checkout {details.lines[0].quantityG} grams</div>}));

import ConsumerPrebooking from "../components/prebooking/ConsumerPrebooking";
import SellerPrebooking from "../components/prebooking/SellerPrebooking";

const grower = {grower_id:"grower1", name:"Local grower", public_area:"Chennai", distance_km:4,
  within_delivery_radius:true, current_crops:["Tomato"], total_harvested_g:23000, completed_orders:2};
const address = {id:"home"};
const baseBooking = {booking_id:"b".repeat(64), flow:"consumer_request", crop_name:"Tomato",
  seller_name:"Local grower", consumer_name:"Buyer", status:"accepted", quantity_g:3000,
  confirmed_quantity_g:0, price_per_kg_paise:6000, amount_paise:18000, required_date:"2099-01-15"};
beforeEach(() => {
  vi.resetAllMocks();
  sessionStorage.clear();
  mock.discoverGrowers.mockResolvedValue({growers:[grower], has_delivery_address:true});
  mock.myBookings.mockResolvedValue({bookings:[]});
  mock.myProduceRequests.mockResolvedValue({bookings:[]});
  mock.createProduceRequest.mockResolvedValue({booking_id:"new"});
  mock.getRequestSettings.mockResolvedValue({accepting_requests:true, public_area:"Chennai"});
  mock.incomingProduceRequests.mockResolvedValue({bookings:[baseBooking]});
  mock.actOnProduceRequest.mockResolvedValue({});
  mock.saveRequestSettings.mockResolvedValue({});
  inventory.mockResolvedValue({inventory:[
    {plant_id:"tomato_harvest",owner_type:"individual",crop_name:"Tomato - CO 1",garden_name:"Garden A",available_quantity_g:5000},
    {plant_id:"small_harvest",owner_type:"individual",crop_name:"Tomato",available_quantity_g:1000},
    {plant_id:"other_crop",owner_type:"individual",crop_name:"Carrot",available_quantity_g:5000},
  ]});
  vi.spyOn(window,"confirm").mockReturnValue(true);
});
afterEach(() => { cleanup(); sessionStorage.clear(); vi.restoreAllMocks(); });

async function fillRequest() {
  fireEvent.click(await screen.findByRole("button",{name:"Request produce"}));
  fireEvent.change(screen.getByLabelText("Crop name"),{target:{value:"New crop"}});
  fireEvent.change(screen.getByLabelText("Quantity (kg)"),{target:{value:"1.5"}});
  fireEvent.change(screen.getByLabelText("Offered price (₹/kg)"),{target:{value:"60"}});
  fireEvent.change(screen.getByLabelText("Required date"),{target:{value:"2099-01-15"}});
  fireEvent.change(screen.getByLabelText("Notes (optional)"),{target:{value:"Fresh produce"}});
}

it("shows grower profiles and permits an independent crop request", async () => {
  render(<ConsumerPrebooking uid="consumer" page="prebooking" address={address}/>);
  expect(await screen.findByText("Local grower")).toBeInTheDocument();
  expect(screen.getByText("23 kg")).toBeInTheDocument();
  await fillRequest();
  const submit = screen.getByRole("button",{name:"Send request"});
  fireEvent.change(screen.getByLabelText("Quantity (kg)"),{target:{value:"0"}});
  expect(submit).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Quantity (kg)"),{target:{value:"1.5"}});
  expect(submit).toBeEnabled();
  fireEvent.click(submit);
  await waitFor(() => expect(mock.createProduceRequest).toHaveBeenCalledWith("consumer",{
    grower_id:"grower1",request_id:expect.any(String),crop_name:"New crop",
    quantity_g:1500,price_per_kg_paise:6000,required_date:"2099-01-15",notes:"Fresh produce",
  }));
  expect(await screen.findByText(/Request sent/)).toBeInTheDocument();
});

it("shows all growers even without a delivery address but disables requests", async () => {
  mock.discoverGrowers.mockResolvedValue({growers:[{...grower,distance_km:null}],has_delivery_address:false});
  render(<ConsumerPrebooking uid="consumer" page="prebooking" address={null}/>);
  expect(await screen.findByText("Local grower")).toBeInTheDocument();
  expect(screen.getByRole("button",{name:"Request produce"})).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Show growers"),{target:{value:"all"}});
  await waitFor(() => expect(mock.discoverGrowers).toHaveBeenCalledWith("consumer","all"));
});

it("retries a timed-out request with exactly the original payload", async () => {
  mock.createProduceRequest.mockRejectedValueOnce(new Error("timeout"));
  render(<ConsumerPrebooking uid="consumer" page="prebooking" address={address}/>);
  await fillRequest();
  fireEvent.click(screen.getByRole("button",{name:"Send request"}));
  await screen.findByText(/Confirmation interrupted/);
  fireEvent.click(screen.getByRole("button",{name:"Retry saved request"}));
  await waitFor(() => expect(mock.createProduceRequest).toHaveBeenCalledTimes(2));
  expect(mock.createProduceRequest.mock.calls[1]).toEqual(mock.createProduceRequest.mock.calls[0]);
  expect(await screen.findByText(/Request sent/)).toBeInTheDocument();
});

it("uses existing checkout for a ready consumer request", async () => {
  mock.myProduceRequests.mockResolvedValue({bookings:[{...baseBooking,status:"ready",
    confirmed_quantity_g:3000,checkout_listing_id:"c".repeat(64)}]});
  render(<ConsumerPrebooking uid="consumer" page="bookings" address={address}/>);
  expect(await screen.findByText("Checkout 3000 grams")).toBeInTheDocument();
});

it("preserves old partial bookings and their checkout", async () => {
  mock.myBookings.mockResolvedValue({bookings:[{...baseBooking,flow:undefined,status:"ready",confirmed_quantity_g:2000,
    amount_paise:12000,expected_harvest:"2099-01-15",checkout_listing_id:"c".repeat(64)}]});
  render(<ConsumerPrebooking uid="consumer" page="bookings" address={address}/>);
  expect(await screen.findByText("Checkout 2000 grams")).toBeInTheDocument();
  expect(screen.getByText(/Partial harvest/)).toBeInTheDocument();
});

it("routes consumer cancellation to the new request API", async () => {
  mock.myProduceRequests.mockResolvedValue({bookings:[baseBooking]});
  mock.cancelProduceRequest.mockResolvedValue({});
  render(<ConsumerPrebooking uid="consumer" page="bookings" address={address}/>);
  fireEvent.click(await screen.findByRole("button",{name:"Cancel booking"}));
  await waitFor(() => expect(mock.cancelProduceRequest).toHaveBeenCalledWith("consumer",baseBooking.booking_id));
  expect(mock.cancelBooking).not.toHaveBeenCalled();
});

it("lets growers accept requests", async () => {
  mock.incomingProduceRequests.mockResolvedValue({bookings:[{...baseBooking,status:"pending"}]});
  render(<SellerPrebooking uid="grower1" mode="individual"/>);
  fireEvent.click(await screen.findByRole("button",{name:"Accept request"}));
  await waitFor(() => expect(mock.actOnProduceRequest).toHaveBeenCalledWith("grower1",baseBooking.booking_id,{action:"accept"}));
});

it("lets growers save availability", async () => {
  render(<SellerPrebooking uid="grower1" mode="individual"/>);
  const checkbox = await screen.findByLabelText("Accept new consumer requests");
  fireEvent.click(checkbox);
  fireEvent.click(screen.getByRole("button",{name:"Save settings"}));
  await waitFor(() => expect(mock.saveRequestSettings).toHaveBeenCalledWith("grower1",{accepting_requests:false,public_area:"Chennai"}));
});

it("allows marking ready only from a matching batch with enough stock", async () => {
  render(<SellerPrebooking uid="grower1" mode="individual"/>);
  const select = await screen.findByLabelText("Harvest inventory");
  const ready = screen.getByRole("button",{name:"Reserve stock & mark ready"});
  expect(ready).toBeDisabled();
  expect(select.options).toHaveLength(2);
  fireEvent.change(select,{target:{value:"tomato_harvest"}});
  expect(ready).toBeEnabled();
  fireEvent.click(ready);
  await waitFor(() => expect(mock.actOnProduceRequest).toHaveBeenCalledWith("grower1",baseBooking.booking_id,
    {action:"ready",plant_id:"tomato_harvest"}));
});
