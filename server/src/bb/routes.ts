def status_callback(request: dict) -> dict:
    # Validate input
    if 'event' not in request or 'productOrder' not in request['event']:
        return {'status': 'rejected', 'error': 'Missing event or productOrder in request'}
    if 'id' not in request['event']['productOrder']:
        return {'status': 'rejected', 'error': 'Missing productOrder id'}

    order_id = request['event']['productOrder']['id']
    # Simulate storing the event
    # store.put("event", hexKey(), { ...request, orderId: order_id, receivedBy: "marketplace" })
    # Simulate successful processing
    return {'status': 'accepted'}
