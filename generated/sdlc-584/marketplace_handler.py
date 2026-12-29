def statusCallbackService(request: dict) -> dict:
    order_id = request.get('event', {}).get('productOrder', {}).get('id')
    if not order_id:
        return {'status': 'rejected', 'error': 'Missing or invalid productOrder.id'}
    return {'status': 'accepted', 'orderId': order_id}
