from typing import Annotated
from fastapi import APIRouter, Depends, Path
from dependencies.auth import require_role
from schemas.orders import CreateOrderRequest, SellerOrderAction
from services.order_service import (
    place_order, cancel_order, update_seller_order, get_order, list_orders,
)

router = APIRouter(tags=["Orders"])
OrderId = Annotated[str, Path(pattern=r"^[a-f0-9]{64}$")]


@router.post("/orders", status_code=201)
def checkout(data: CreateOrderRequest,
             user: dict = Depends(require_role("consumer"))):
    return place_order(user["uid"], data)


@router.get("/orders/my")
def my_orders(user: dict = Depends(require_role("consumer"))):
    return list_orders(user["uid"])


@router.get("/orders/{order_id}")
def order_details(order_id: OrderId,
                  user: dict = Depends(require_role("consumer", "grower"))):
    return get_order(user["uid"], order_id)


@router.patch("/orders/{order_id}/cancel")
def cancel(order_id: OrderId,
           user: dict = Depends(require_role("consumer"))):
    return cancel_order(user["uid"], order_id)


@router.get("/seller/orders")
def seller_orders(user: dict = Depends(require_role("grower"))):
    return list_orders(user["uid"], seller_view=True)


@router.patch("/seller/orders/{order_id}")
def seller_action(order_id: OrderId, data: SellerOrderAction,
                  user: dict = Depends(require_role("grower"))):
    return update_seller_order(user["uid"], order_id, data.action)
