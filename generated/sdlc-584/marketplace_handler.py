def statusCallbackService(request: dict) -> dict:
    order_id = request.get('event', {}).get('productOrder', {}).get('id')
    if not order_id:
        return {'error': 'Missing required field: event.productOrder.id'}
    # Simulate storing the event
    event_record = {'orderId': order_id, 'receivedBy': 'marketplace'}
    # Here you would normally store the event_record in a database
    return {'status': 'accepted', 'message': 'Event processed successfully'}
