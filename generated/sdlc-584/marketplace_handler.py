def status_callback(request: dict) -> dict:
    order_id = request.get('event', {}).get('productOrder', {}).get('id')
    if not order_id:
        return {'status': 'rejected', 'error': 'Missing productOrder.id in the request'}
    # Simulate storing the event
    # store.put("event", hexKey(), { ...request, orderId: order_id, receivedBy: "marketplace" })
    return {'status': 'accepted'}
