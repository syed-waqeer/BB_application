def status_callback(request: dict) -> dict:
    order_id = request.get('event', {}).get('productOrder', {}).get('id')
    if not order_id:
        return {'success': False, 'message': 'Missing required field: event.productOrder.id'}
    state = request.get('event', {}).get('productOrder', {}).get('state')
    if state not in ['pending', 'completed', 'cancelled']:
        return {'success': False, 'message': 'Invalid state value'}
    # Simulating storage of the event
    event_storage = {}
    event_storage[order_id] = {'orderId': order_id, 'state': state}
    return {'success': True, 'message': 'Event processed successfully.'}
