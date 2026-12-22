"""Shared stock calculation for marketplace and existing community finance."""
from fastapi import HTTPException


def community_stock_balance(crop):
    delivered = crop.get("delivered_grams", 0)
    sold = crop.get("sold_grams", 0)
    reserved = crop.get("marketplace_reserved_grams", 0)
    if any(type(n) is not int or n < 0 for n in (delivered, sold, reserved)):
        raise HTTPException(409, "Invalid community stock quantity")
    if sold + reserved > delivered:
        raise HTTPException(409, "Inconsistent community inventory")
    return delivered, sold, reserved, delivered - sold - reserved


def ensure_no_marketplace_reservations(project):
    for crop in project.get("crops", []):
        _, _, reserved, _ = community_stock_balance(crop)
        if reserved:
            raise HTTPException(
                409, "Cancel or complete marketplace listings before this action"
            )
