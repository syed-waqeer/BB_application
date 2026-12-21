def status_callback_tmf622(request: dict) -> dict:
    order_id = request.get('event', {}).get('productOrder', {}).get('id')
    if not order_id:
        return {'status': 'rejected', 'error': 'event.productOrder.id must reference an existing order'}
    # Simulate storing the event
    store.put('event', hexKey(), {**request, 'orderId': order_id, 'receivedBy': 'marketplace'})
    return {'status': 'accepted'}
