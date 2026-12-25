"""Run against the existing demo-greennova emulator only."""
from datetime import timedelta
from concurrent.futures import ThreadPoolExecutor
import uuid

import pytest
from fastapi import HTTPException
from google.cloud.firestore_v1.base_query import FieldFilter

from schemas.prebooking import CreatePrebookingOffer, CreatePrebooking
from schemas.orders import CreateOrderRequest
from schemas.marketplace import UpdateListingRequest

pytestmark = pytest.mark.integration


@pytest.fixture
def scenario(seller_module, emulator_db):
    from services import prebooking_service as p, order_service as o, marketplace_service as m
    nonce = uuid.uuid4().hex
    seller, buyer, other = ("seller_"+nonce, "buyer_"+nonce, "other_"+nonce)
    db = emulator_db
    refs = []
    address = dict(formatted_address="Demo street", house_number="10", landmark="",
                   latitude=13.0, longitude=80.0)
    def setdoc(ref, data):
        ref.set(data)
        refs.append(ref)
        return ref
    setdoc(db.collection("users").document(seller), {"uid":seller,"role":"grower","name":"Test seller"})
    for uid in (buyer,other):
        user = setdoc(db.collection("users").document(uid), {"uid":uid,"role":"consumer","selected_address_id":"test"})
        setdoc(user.collection("addresses").document("test"), address)
    for key in ("individual_"+seller, "community_"+nonce):
        setdoc(db.collection("seller_delivery_locations").document(key),
               {"latitude":13.0,"longitude":80.0,"delivery_radius_km":10,"active":True})
    plant = setdoc(db.collection("garden_plants").document(nonce),
                   {"user_id":seller,"crop_name":"Tomato","status":"growing"})
    inventory = setdoc(db.collection("inventory_batches").document(nonce),
                       {"inventory_id":nonce,"plant_id":nonce,"owner_id":seller,
                        "owner_type":"individual","crop_name":"Tomato","total_quantity_g":2000,
                        "available_quantity_g":2000,"reserved_quantity_g":0,"sold_quantity_g":0,
                        "damaged_quantity_g":0,"listed_quantity_g":0})
    community = setdoc(db.collection("communities").document(nonce),{"name":"Demo community"})
    setdoc(community.collection("members").document(seller),{"uid":seller,"role":"admin"})
    project = setdoc(community.collection("projects").document(nonce),
                     {"name":"Tomato project","created_by":seller,"status":"cultivating",
                      "finance_finalized":False,"total_revenue_paise":0,
                      "crops":[{"crop_name":"tomato","target_grams":6000,"committed_grams":6000,
                                "delivered_grams":0,"sold_grams":0,"marketplace_reserved_grams":0}]})
    def publish(community=False):
        source = ({"owner_type":"community","community_id":nonce,"project_id":nonce,"crop_name":"tomato"}
                  if community else {"owner_type":"individual","plant_id":nonce})
        future = p.today()+timedelta(days=5)
        return p.publish(seller,CreatePrebookingOffer(**source,quantity_g=5000,
                         price_per_kg_paise=6000,expected_harvest=future,booking_deadline=future))
    def book(offer, quantity=3000, uid=buyer):
        return p.book(uid,CreatePrebooking(offer_id=offer["offer_id"],quantity_g=quantity,
                                           expected_price_per_kg_paise=6000))
    def checkout(b, uid=buyer, quantity=None, request="test_checkout"):
        data=CreateOrderRequest(address_id="test",expected_address=address,payment_method="cod",
              request_id=request,items=[{"listing_id":b["checkout_listing_id"],
                  "quantity_g":quantity or b["confirmed_quantity_g"],"expected_price_per_kg_paise":6000}])
        return o.place_order(uid,data)["orders"][0]
    try:
        yield dict(db=db,p=p,o=o,m=m,seller=seller,buyer=buyer,other=other,plant=plant,
                   inventory=inventory,project=project,publish=publish,book=book,checkout=checkout)
    finally:
        for collection, field, uid in [
            ("prebooking_listings","owner_id",seller),("prebookings","seller_id",seller),
            ("marketplace_listings","owner_id",seller),("orders","seller_id",seller),
            ("order_checkouts","consumer_id",buyer),("order_checkouts","consumer_id",other),
            ("inventory_movements","owner_id",seller)
        ]:
            for doc in db.collection(collection).where(filter=FieldFilter(field,"==",uid)).stream():
                doc.reference.delete()
        for name in ("transactions","marketplace_movements"):
            for doc in project.collection(name).stream():
                doc.reference.delete()
        for ref in reversed(refs):
            ref.delete()


def fails(code, function, *args, **kwargs):
    with pytest.raises(HTTPException) as error:
        function(*args, **kwargs)
    assert error.value.status_code==code


def test_individual_partial_and_checkout(scenario):
    s=scenario
    offer=s["publish"]()
    b=s["book"](offer)
    assert s["book"](offer)==b
    bid=b["booking_id"]
    fails(409,s["book"],offer,2500,s["other"])
    fails(403,s["p"].change_booking,s["other"],bid,"accept")
    s["p"].change_booking(s["seller"],bid,"accept")
    fails(409,s["p"].change_booking,s["seller"],bid,"ready",2000)
    s["plant"].update({"status":"harvested"})
    b=s["p"].change_booking(s["seller"],bid,"ready",2000)
    assert b["amount_paise"]==12000
    assert s["inventory"].get().to_dict()["available_quantity_g"]==0
    assert not any(x["listing_id"]==b["checkout_listing_id"] for x in s["m"].get_marketplace()["listings"])
    fails(409,s["m"].update_listing,s["seller"],b["checkout_listing_id"],UpdateListingRequest(status="active"))
    fails(403,s["checkout"],b,s["other"])
    fails(409,s["checkout"],b,s["buyer"],1000)
    order=s["checkout"](b)
    assert s["checkout"](b)==order
    assert s["p"].bookings(s["buyer"])["bookings"][0]["status"]=="converted"
    s["o"].cancel_order(s["buyer"],order["order_id"])
    assert s["inventory"].get().to_dict()["available_quantity_g"]==2000


def test_ready_cancellation(scenario):
    s=scenario
    b=s["book"](s["publish"](),1000)
    bid=b["booking_id"]
    s["p"].change_booking(s["seller"],bid,"accept")
    s["plant"].update({"status":"harvested"})
    s["p"].change_booking(s["seller"],bid,"ready",1000)
    s["p"].change_booking(s["buyer"],bid,"cancel",consumer=True)
    s["p"].change_booking(s["buyer"],bid,"cancel",consumer=True)
    assert s["inventory"].get().to_dict()["available_quantity_g"]==2000
    assert s["p"].seller_offers(s["seller"])["offers"][0]["booked_g"]==0


def test_community_delivered_stock(scenario):
    s=scenario
    b=s["book"](s["publish"](True),1000)
    bid=b["booking_id"]
    s["p"].change_booking(s["seller"],bid,"accept")
    fails(409,s["p"].change_booking,s["seller"],bid,"ready",1000)
    p=s["project"].get().to_dict()
    p["crops"][0]["delivered_grams"]=6000
    s["project"].update({"status":"fulfilled","crops":p["crops"]})
    b=s["p"].change_booking(s["seller"],bid,"ready",1000)
    order=s["checkout"](b)
    s["o"].update_seller_order(s["seller"],order["order_id"],"accept")
    s["o"].update_seller_order(s["seller"],order["order_id"],"fulfil")
    c=s["project"].get().to_dict()["crops"][0]
    assert c["marketplace_reserved_grams"]==0 and c["sold_grams"]==1000


def test_concurrent_booking_cap(scenario):
    s=scenario
    offer=s["publish"]()
    def reserve(uid):
        try:
            s["book"](offer,4000,uid)
            return 201
        except HTTPException as exc:
            return exc.status_code
    with ThreadPoolExecutor(max_workers=2) as pool:
        results=list(pool.map(reserve,[s["buyer"],s["other"]]))
    assert sorted(results)==[201,409]
    assert s["p"].seller_offers(s["seller"])["offers"][0]["booked_g"]==4000
