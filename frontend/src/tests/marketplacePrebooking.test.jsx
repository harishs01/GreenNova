import React from "react";
import { beforeEach, afterEach, it, expect, vi } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
const mock = vi.hoisted(()=>({
  browseOffers:vi.fn(),myBookings:vi.fn(),createBooking:vi.fn(),cancelBooking:vi.fn()
}));
vi.mock("../services/prebookingService",()=>mock);
vi.mock("../config/firebase",()=>({auth:{currentUser:{uid:"consumer"}}}));
vi.mock("../services/api",()=>({default:{request:vi.fn()}}));
vi.mock("../components/Orders",()=>({Checkout:({details})=><div>Checkout {details.lines[0].quantityG} grams</div>}));
import ConsumerPrebooking from "../components/prebooking/ConsumerPrebooking";

const offer={offer_id:"a".repeat(64),crop_name:"Tomato",seller_name:"Grower",
  owner_type:"individual",price_per_kg_paise:6000,quantity_g:5000,booked_g:2000,
  available_g:3000,distance_km:2,expected_harvest:"2099-01-15",booking_deadline:"2099-01-14"};
const address={id:"home"};
beforeEach(()=>{
  vi.clearAllMocks();
  mock.browseOffers.mockResolvedValue({offers:[offer]});
  mock.myBookings.mockResolvedValue({bookings:[]});
  mock.createBooking.mockResolvedValue({});
  vi.spyOn(window,"confirm").mockReturnValue(true);
});
afterEach(()=>{cleanup();vi.restoreAllMocks();});

it("validates quantity before submitting a future booking",async()=>{
  render(<ConsumerPrebooking uid="consumer" page="prebooking" address={address}/>);
  const quantity=await screen.findByLabelText("Quantity (kg)");
  const submit=screen.getByRole("button",{name:"Request pre-booking"});
  fireEvent.change(quantity,{target:{value:"4"}});
  expect(submit).toBeDisabled();
  fireEvent.change(quantity,{target:{value:"1.5"}});
  expect(submit).toBeEnabled();
  fireEvent.click(submit);
  await waitFor(()=>expect(mock.createBooking).toHaveBeenCalledWith("consumer",{
    offer_id:offer.offer_id,quantity_g:1500,expected_price_per_kg_paise:6000
  }));
});

it("shows confirmed partial quantity in the existing checkout",async()=>{
  mock.myBookings.mockResolvedValue({bookings:[{
    booking_id:"b".repeat(64),crop_name:"Tomato",seller_name:"Grower",status:"ready",
    quantity_g:3000,confirmed_quantity_g:2000,price_per_kg_paise:6000,amount_paise:12000,
    expected_harvest:offer.expected_harvest,checkout_listing_id:"c".repeat(64)
  }]});
  render(<ConsumerPrebooking uid="consumer" page="bookings" address={address}/>);
  expect(await screen.findByText("Checkout 2000 grams")).toBeInTheDocument();
  expect(screen.getByText(/Partial harvest/)).toBeInTheDocument();
});
