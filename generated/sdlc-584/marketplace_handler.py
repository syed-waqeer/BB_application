def statusCallbackService(request: dict) -> dict:
    # Validate input
    if 'event' not in request or 'productOrder' not in request['event'] or 'id' not in request['event']['productOrder']:
        return {'status': 'rejected', 'error': 'Missing required field: event.productOrder.id'}
    if not request['event']['productOrder']['id']:
        return {'status': 'rejected', 'error': 'Invalid input: event.productOrder.id cannot be empty'}

    # Process the event
    order_id = request['event']['productOrder']['id']
    # Here you would typically store the event or perform further processing
    # For this example, we will just return a success response
    return {'status': 'accepted'}
