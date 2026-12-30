def statusCallbackService(request: dict) -> dict:
    order_id = request.get('event', {}).get('productOrder', {}).get('id')
    if not order_id:
        return {"status": "rejected", "error": "Missing required field: event.productOrder.id"}
    return {"status": "accepted", "orderId": order_id}
