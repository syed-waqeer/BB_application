def status_callback_service(request: dict) -> dict:
    order_id = request.get('event', {}).get('productOrder', {}).get('id')
    if not order_id:
        return {'status': 'rejected', 'error': 'Missing required field: event.productOrder.id'}
    if not isinstance(order_id, str) or order_id.strip() == '':
        return {'status': 'rejected', 'error': 'Invalid input: event.productOrder.id must be a non-empty string'}
    return {'status': 'accepted'}
