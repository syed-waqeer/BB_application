def status_callback(request: dict) -> dict:
    # Validate input
    if 'event' not in request or 'productOrder' not in request['event'] or 'id' not in request['event']['productOrder']:
        return {'status': 'rejected', 'error': 'Missing required field: event.productOrder.id'}
    order_id = request['event']['productOrder']['id']
    if not order_id:
        return {'status': 'rejected', 'error': 'Invalid order ID'}
    # Simulate storing the event
    event_storage = { 'orderId': order_id, 'receivedBy': 'marketplace' }
    return {'status': 'accepted'}
