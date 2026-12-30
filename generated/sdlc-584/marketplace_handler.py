def statusCallbackService(request: dict) -> dict:
    order_id = request.get('event', {}).get('productOrder', {}).get('id')
    if not order_id or order_id == '':
        return {"status": "rejected", "error": "Missing or empty required field: event.productOrder.id"}
    return {"status": "accepted", "orderId": order_id}
