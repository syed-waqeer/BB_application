def product_order_notification(request: dict) -> dict:
    # Validate input
    if 'event' not in request or 'productOrder' not in request['event'] or 'id' not in request['event']['productOrder']:
        return {'status': 'rejected', 'error': 'Missing required field: event.productOrder.id'}

    order_id = request['event']['productOrder']['id']
    # Simulate storing the event
    return {'status': 'accepted'}
